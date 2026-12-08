// Orders service (spec Rules 1-11, 13, 20, 24; Decisions 1 and 4). The only code that creates orders or changes
// their status (golden rule 7). Every function runs one transaction that writes the order, its stock movements,
// an `order_events` row and its outbox rows together (golden rules 8-9).
//
// Lock order, the same everywhere so two transactions never deadlock: customer row -> slot (advisory) -> order
// number counter -> stock pools (id order) for creates; order row -> stock pools (id order) for changes.

import { randomUUID } from "node:crypto";
import {
  formatOrderNumber,
  MAX_LINE_QTY,
  orderYear,
  phoenixDate,
  addDays,
  type CheckoutItem,
  type CheckoutRequest,
  type CreateOrderResponse,
  type CustomerCancel,
  type MyOrdersResponse,
  type OrderStatus,
  type OrderView,
  type OwnerSettings,
  type PaymentMethod,
} from "@halalicious/contracts";
import { and, asc, count, desc, eq, gte, inArray, lt, lte, or, sql } from "drizzle-orm";
import { getDb, type DbOrTx } from "../db/client";
import {
  categories,
  customers,
  locationPickupRules,
  locationProducts,
  locations,
  optionGroups,
  orderEvents,
  orderItems,
  orderNumberCounters,
  orders,
  productOptionGroups,
  products,
} from "../db/schema";
import { effectivePrice } from "./catalog-pricing";
import {
  CancelNotAllowedError,
  ForbiddenError,
  IdempotencyConflictError,
  InvalidTransitionError,
  NotFoundError,
  OutOfStockError,
  RateLimitedError,
  ValidationError,
  type ErrorDetail,
} from "./errors";
import { hashToken, statusToken, tokensEqual } from "./links";
import { assertSlotOpen, isPickupTimeOpen } from "./locations";
import {
  cancelledMessages,
  confirmedMessages,
  createdMessages,
  declinedMessages,
  expiredMessages,
  orderSnapshot,
  orderTime,
  writeOutbox,
  type MessageContext,
  type OutboxMessage,
} from "./order-messages";
import { checkQty, lineEstimateCents, orderEstimate, type QtyProblem } from "./pricing";
import { getOwnerSettings } from "./settings";
import { deductHeld, holdLine, lockPoolsForProducts, lockPoolsOfLines, releaseLines, stockWeekStart } from "./stock";

type OrderRow = typeof orders.$inferSelect;
type ItemRow = typeof orderItems.$inferSelect;

/** Who made a change, for `order_events` (actor_type + actor_id). */
export type OrderActor =
  | { type: "customer"; id: string }
  | { type: "staff"; id: string }
  | { type: "token"; id: string }
  | { type: "system" };

export interface OrderEnv {
  ORDER_LINK_SECRET?: string;
  OWNER_EMAILS?: string;
}

export interface OrderServiceOptions {
  db?: DbOrTx;
  now?: Date;
  /** Defaults to `process.env`; tests pass their own. */
  env?: OrderEnv;
}

/**
 * A signed-in customer, identified by the verified sign-in email (ADR-0003). Rule 19: an order belongs to the
 * account only when the email typed for that order matches; a phone number alone never links an order.
 */
export interface CustomerAccount {
  email: string;
}

// ---------- statuses (Rule 1) ----------

/** The only status changes there are; anything else throws INVALID_TRANSITION. */
export const ALLOWED_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  pending: ["confirmed", "declined", "expired", "cancelled"],
  confirmed: ["ready", "cancelled"],
  // The owner can stop any order before pickup (decided 2026-12-08); customers cannot cancel a ready order.
  ready: ["picked_up", "cancelled"],
  picked_up: [],
  declined: [],
  expired: [],
  cancelled: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

/**
 * Whether the customer may cancel online right now (`customer_cancel`, read at the moment of use, Guardrail 1).
 * Cut-off (Rule 8) = pickup slot start minus the location's lead time.
 */
export function customerCanCancel(
  order: Pick<OrderRow, "status" | "pickupAt" | "requestedSlotAt">,
  mode: CustomerCancel,
  leadMinutes: number,
  now: Date,
): boolean {
  if (mode === "call_only") return false;
  if (order.status === "pending") return true;
  if (mode === "pending_only" || order.status !== "confirmed") return false;
  const slot = order.pickupAt ?? order.requestedSlotAt;
  return !!slot && now.getTime() < slot.getTime() - leadMinutes * 60_000;
}

// ---------- shared helpers ----------

/** Postgres error code and constraint, also when Drizzle wraps the driver error. */
function pgError(err: unknown): { code?: string; constraint?: string } {
  for (let e: unknown = err; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    const { code, constraint } = e as { code?: unknown; constraint?: unknown };
    if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) {
      return { code, constraint: typeof constraint === "string" ? constraint : undefined };
    }
  }
  return {};
}

/** Advisory-lock namespace for pickup slots (two-key form, separate from the single-key test locks). */
const SLOT_LOCK_NAMESPACE = 7779;

const formatAddress = (l: typeof locations.$inferSelect) => `${l.address}, ${l.city}, ${l.state} ${l.zip}`;

async function leadMinutesOf(tx: DbOrTx, locationId: string): Promise<number> {
  const [rules] = await tx
    .select({ leadMinutes: locationPickupRules.leadMinutes })
    .from(locationPickupRules)
    .where(eq(locationPickupRules.locationId, locationId));
  return rules?.leadMinutes ?? 0;
}

async function itemsOf(tx: DbOrTx, orderId: string): Promise<ItemRow[]> {
  return tx.select().from(orderItems).where(eq(orderItems.orderId, orderId)).orderBy(asc(orderItems.sort));
}

/** The order as the customer sees it (status page, account, checkout answer). */
function toView(order: OrderRow, items: readonly ItemRow[], customerCancel: CustomerCancel, leadMinutes: number, now: Date): OrderView {
  const snap = orderSnapshot(order, items, null);
  return {
    number: order.number,
    status: order.status,
    location: { id: order.locationId, name: order.locationName, address: order.locationAddress },
    requestedSlot: snap.requestedSlot,
    pickup: snap.pickup,
    items: snap.items,
    estTotalCents: order.estTotalCents,
    hasAskForPrice: order.hasAskForPrice,
    customerNote: order.customerNote,
    statusReason: order.statusReason,
    paymentStatus: order.paymentStatus,
    canCancel: customerCanCancel(order, customerCancel, leadMinutes, now),
    createdAt: order.createdAt.toISOString(),
    confirmedAt: order.confirmedAt?.toISOString() ?? null,
  };
}

async function viewOf(tx: DbOrTx, order: OrderRow, now: Date, settings?: OwnerSettings): Promise<OrderView> {
  // One query at a time: a transaction has a single connection.
  const items = await itemsOf(tx, order.id);
  const s = settings ?? (await getOwnerSettings({ db: tx }));
  return toView(order, items, s.customer_cancel, await leadMinutesOf(tx, order.locationId), now);
}

async function messageContext(tx: DbOrTx, order: OrderRow, settings: OwnerSettings, env: OrderEnv): Promise<MessageContext> {
  const items = await itemsOf(tx, order.id);
  const [location] = await tx.select({ mapUrl: locations.mapUrl }).from(locations).where(eq(locations.id, order.locationId));
  const [customer] = order.customerId
    ? await tx.select({ phone: customers.phone }).from(customers).where(eq(customers.id, order.customerId))
    : [];
  return {
    order,
    items,
    mapUrl: location?.mapUrl ?? null,
    customerPhone: customer?.phone ?? null,
    settings,
    ownerEmailsEnv: env.OWNER_EMAILS,
  };
}

/** Locks the order row for a change; unknown id -> NOT_FOUND. */
async function lockOrder(tx: DbOrTx, where: { id: string } | { number: string }): Promise<OrderRow> {
  const [order] = await tx
    .select()
    .from(orders)
    .where("id" in where ? eq(orders.id, where.id) : eq(orders.number, where.number))
    .for("update");
  if (!order) throw new NotFoundError();
  return order;
}

/** Applies one status change after checking Rule 1, and writes its `order_events` row. */
async function transition(
  tx: DbOrTx,
  order: OrderRow,
  to: OrderStatus,
  actor: OrderActor,
  now: Date,
  patch: Partial<typeof orders.$inferInsert> = {},
  data: Record<string, unknown> = {},
): Promise<OrderRow> {
  if (!canTransition(order.status, to)) throw new InvalidTransitionError(order.status, to);
  const [updated] = await tx
    .update(orders)
    .set({ ...patch, status: to, updatedAt: now })
    .where(eq(orders.id, order.id))
    .returning();
  await tx.insert(orderEvents).values({
    orderId: order.id,
    type: to,
    actorType: actor.type,
    actorId: "id" in actor ? actor.id : null,
    data: { from: order.status, ...data },
    at: now,
  });
  return updated!;
}

const cleanReason = (reason: string | null | undefined) => reason?.trim().slice(0, 200) || null;

// ---------- create (Rules 3-9, 11, 13; acceptance criteria 1-4) ----------

interface PricedLine {
  productId: string;
  name: string;
  unit: ItemRow["unit"];
  qty: number;
  options: Record<string, string>;
  unitPriceCents: number | null;
  lineEstCents: number | null;
}

const QTY_MESSAGES: Record<QtyProblem, (p: { minQty: number; stepQty: number; unit: string }) => string> = {
  invalid: () => "Enter a quantity",
  not_whole: () => "Whole numbers only for this item",
  too_many: () => `At most ${MAX_LINE_QTY} per item`,
  below_min: (p) => `At least ${p.minQty} ${p.unit}`,
  not_a_step: (p) => `Choose steps of ${p.stepQty} ${p.unit}`,
};

/**
 * Reloads every product from the database and prices the lines (Rules 3-6): only items the location sells,
 * only options the product offers, valid quantities. Prices from the browser never reach this function.
 */
async function priceLines(tx: DbOrTx, locationId: string, items: readonly CheckoutItem[], now: Date): Promise<PricedLine[]> {
  const ids = [...new Set(items.map((i) => i.productId))];
  const rows = await tx
      .select({
        id: products.id,
        name: products.name,
        unit: products.unit,
        priceCents: products.priceCents,
        specialPriceCents: products.specialPriceCents,
        specialStartsAt: products.specialStartsAt,
        specialEndsAt: products.specialEndsAt,
        minQty: products.minQty,
        stepQty: products.stepQty,
      })
      .from(products)
      .innerJoin(categories, eq(categories.id, products.categoryId))
      .innerJoin(locationProducts, and(eq(locationProducts.productId, products.id), eq(locationProducts.locationId, locationId)))
      .where(and(inArray(products.id, ids), eq(products.active, true), eq(categories.active, true), eq(locationProducts.active, true)));
  const groups = await tx
    .select({ productId: productOptionGroups.productId, id: optionGroups.id, choices: optionGroups.choices })
    .from(productOptionGroups)
    .innerJoin(optionGroups, eq(optionGroups.id, productOptionGroups.groupId))
    .where(inArray(productOptionGroups.productId, ids));
  const byId = new Map(rows.map((r) => [r.id, r]));

  const problems: ErrorDetail[] = [];
  const lines: PricedLine[] = [];
  items.forEach((item, i) => {
    const p = byId.get(item.productId);
    if (!p) {
      problems.push({ path: `items.${i}.productId`, message: "This item is not sold at this location" });
      return;
    }
    const rules = { unit: p.unit, minQty: Number(p.minQty), stepQty: Number(p.stepQty) };
    const qtyProblem = checkQty(rules, item.qty);
    if (qtyProblem) problems.push({ path: `items.${i}.qty`, message: QTY_MESSAGES[qtyProblem](rules) });
    for (const [group, choice] of Object.entries(item.options)) {
      const offered = groups.find((g) => g.productId === p.id && g.id === group);
      if (!offered) problems.push({ path: `items.${i}.options.${group}`, message: "Not an option for this item" });
      else if (!offered.choices.includes(choice)) {
        problems.push({ path: `items.${i}.options.${group}`, message: "Choose one of the listed options" });
      }
    }
    if (qtyProblem) return;
    const { priceCents } = effectivePrice(p, now);
    lines.push({
      productId: p.id,
      name: p.name,
      unit: p.unit,
      qty: item.qty,
      options: item.options,
      unitPriceCents: priceCents,
      lineEstCents: lineEstimateCents(priceCents, item.qty),
    });
  });
  if (problems.length) throw new ValidationError(problems);
  return lines;
}

/** Next number for the Arizona year of `now` (Decision 1). The counter row stays locked until commit. */
async function nextOrderNumber(tx: DbOrTx, now: Date): Promise<string> {
  const year = orderYear(now);
  const [row] = await tx
    .insert(orderNumberCounters)
    .values({ year, lastValue: 1 })
    .onConflictDoUpdate({ target: orderNumberCounters.year, set: { lastValue: sql`${orderNumberCounters.lastValue} + 1` } })
    .returning({ lastValue: orderNumberCounters.lastValue });
  return formatOrderNumber(year, row!.lastValue);
}

/**
 * Finds or creates the customer by phone and locks the row, so orders from one phone take turns and the daily
 * limit holds. A guest checkout may update the name of a guest record but never replaces a stored email: the
 * order keeps its own copy of the email for its messages.
 */
async function upsertCustomer(tx: DbOrTx, c: CheckoutRequest["customer"], now: Date) {
  const [row] = await tx
    .insert(customers)
    .values({ name: c.name, phone: c.phone, email: c.email, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: customers.phone,
      set: {
        name: sql`case when ${customers.userId} is null then excluded.name else ${customers.name} end`,
        email: sql`coalesce(${customers.email}, excluded.email)`,
        updatedAt: now,
      },
    })
    .returning();
  return row!;
}

/** Options in a fixed order, so `{a, b}` and `{b, a}` compare equal. */
const optionsKey = (o: Record<string, string>) => JSON.stringify(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));

/**
 * Same Idempotency-Key again: the identical checkout gets its order back. Anything different (customer, email,
 * note, location, slot, or any line's item, quantity or options) is a conflict, never a silent replay.
 */
async function replay(tx: DbOrTx, existing: OrderRow, request: CheckoutRequest, secret: string | undefined, now: Date) {
  const [customer] = existing.customerId
    ? await tx.select({ phone: customers.phone }).from(customers).where(eq(customers.id, existing.customerId))
    : [];
  const items = await itemsOf(tx, existing.id);
  const lineKey = (l: { productId: string; qty: number; options: Record<string, string> }) =>
    `${l.productId}|${l.qty.toFixed(2)}|${optionsKey(l.options)}`;
  const sameCheckout =
    customer?.phone === request.customer.phone &&
    existing.customerName === request.customer.name &&
    existing.customerEmail === request.customer.email &&
    existing.customerNote === (request.note?.trim() || null) &&
    existing.locationId === request.locationId &&
    existing.requestedSlotAt?.getTime() === Date.parse(request.slotStartsAt) &&
    items.map((i) => lineKey({ productId: i.productId, qty: Number(i.qty), options: i.options })).join("\n") ===
      request.items.map((i) => lineKey(i)).join("\n");
  if (!sameCheckout) throw new IdempotencyConflictError();
  return { order: await viewOf(tx, existing, now), statusToken: statusToken(existing.id, secret) };
}

async function findByIdempotencyKey(tx: DbOrTx, key: string): Promise<OrderRow | undefined> {
  const [row] = await tx.select().from(orders).where(eq(orders.idempotencyKey, key));
  return row;
}

/**
 * Places a web order (POST /orders), all in one transaction: customer, slot check, repricing, order number,
 * order + lines, stock holds, `created` event and outbox rows. `request` is the parsed `CheckoutRequest`
 * (Turnstile already verified by the api). Returns the order and its status-page token.
 */
export async function createOrder(
  request: CheckoutRequest,
  opts: OrderServiceOptions & {
    idempotencyKey: string;
    /** Reads the time; tests replace it. Read again after the slot lock, which can wait. Default: `now`, else the real clock. */
    clock?: () => Date;
  },
): Promise<CreateOrderResponse> {
  const { db = getDb(), env = process.env, idempotencyKey } = opts;
  const clock = opts.clock ?? (() => opts.now ?? new Date());
  const orderId = randomUUID();
  // Throws before anything is written when ORDER_LINK_SECRET is missing or short.
  const token = statusToken(orderId, env.ORDER_LINK_SECRET);
  try {
    return await db.transaction((tx) => createInTx(tx, { request, orderId, token, idempotencyKey, clock, env }));
  } catch (err) {
    const { code, constraint } = pgError(err);
    if (code !== "23505" || constraint !== "orders_idempotency_key_unique") throw err;
    // A parallel request with the same key committed first (double tap): answer with that order.
    return db.transaction(async (tx) => {
      const existing = await findByIdempotencyKey(tx, idempotencyKey);
      if (!existing) throw err;
      return replay(tx, existing, request, env.ORDER_LINK_SECRET, clock());
    });
  }
}

async function createInTx(
  tx: DbOrTx,
  a: { request: CheckoutRequest; orderId: string; token: string; idempotencyKey: string; clock: () => Date; env: OrderEnv },
): Promise<CreateOrderResponse> {
  const { request, orderId, token, idempotencyKey, clock, env } = a;
  const startedAt = clock();
  const existing = await findByIdempotencyKey(tx, idempotencyKey);
  if (existing) return replay(tx, existing, request, env.ORDER_LINK_SECRET, startedAt);

  const settings = await getOwnerSettings({ db: tx });

  // Customer (locked), block and daily limit (Rule 9).
  const customer = await upsertCustomer(tx, request.customer, startedAt);
  // A double tap from the same phone waited on that lock: the first request may have committed meanwhile.
  const committed = await findByIdempotencyKey(tx, idempotencyKey);
  if (committed) return replay(tx, committed, request, env.ORDER_LINK_SECRET, startedAt);
  if (customer.blockedAt) throw new ForbiddenError();

  // Slot (Rule 7): lock it, then check it with the orders that already hold a place.
  const slotIso = new Date(Date.parse(request.slotStartsAt)).toISOString();
  await tx.execute(sql`select pg_advisory_xact_lock(${sql.raw(String(SLOT_LOCK_NAMESPACE))}, hashtext(${`${request.locationId}|${slotIso}`}))`);
  // Read the clock again: waiting for the lock may have taken the slot past its cut-off.
  const now = clock();
  // Daily limit (Rule 9) for the Arizona day this order is stamped with. The customer row is still locked, so
  // orders from one phone take turns.
  const dayStart = new Date(`${phoenixDate(now)}T00:00:00-07:00`);
  const [today] = await tx
    .select({ n: count() })
    .from(orders)
    .where(
      and(
        eq(orders.customerId, customer.id),
        eq(orders.source, "web"),
        gte(orders.createdAt, dayStart),
        lt(orders.createdAt, new Date(`${addDays(phoenixDate(now), 1)}T00:00:00-07:00`)),
      ),
    );
  if ((today?.n ?? 0) >= settings.orders_per_phone_per_day) throw new RateLimitedError();
  const { location, slot } = await assertSlotOpen(tx, request.locationId, request.slotStartsAt, now);
  const slotAt = new Date(slot.startsAt);

  // Lines, repriced from the database (Rules 3-6).
  const lines = await priceLines(tx, location.id, request.items, now);
  const estimate = orderEstimate(lines.map((l) => ({ lineEstCents: l.lineEstCents, available: true })));

  const number = await nextOrderNumber(tx, now);
  const [order] = await tx
    .insert(orders)
    .values({
      id: orderId,
      number,
      publicTokenHash: hashToken(token),
      customerId: customer.id,
      locationId: location.id,
      locationName: location.name,
      locationAddress: formatAddress(location),
      customerName: request.customer.name,
      customerEmail: request.customer.email,
      requestedSlotAt: slotAt,
      status: "pending",
      source: "web",
      estTotalCents: estimate.estTotalCents,
      hasAskForPrice: estimate.hasAskForPrice,
      customerNote: request.note?.trim() || null,
      idempotencyKey,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  const items = (
    await tx
      .insert(orderItems)
      .values(
        lines.map((l, i) => ({
          orderId,
          productId: l.productId,
          nameSnapshot: l.name,
          unit: l.unit,
          qty: l.qty.toFixed(2),
          unitPriceCents: l.unitPriceCents,
          lineEstCents: l.lineEstCents,
          options: l.options,
          sort: i,
          createdAt: now,
          updatedAt: now,
        })),
      )
      .returning()
  ).sort((x, y) => x.sort - y.sort);

  // Stock holds (Rule 13): lock every pool first, in id order, then hold line by line.
  const slotDate = phoenixDate(slotAt);
  await lockPoolsForProducts(tx, [...new Set(items.map((i) => i.productId))], location.id, stockWeekStart(slotDate, settings.stock_week_start));
  for (const [i, item] of items.entries()) {
    try {
      await holdLine(
        tx,
        { productId: item.productId, unit: item.unit, locationId: location.id, slotDate, qty: Number(item.qty), orderItemId: item.id },
        settings,
      );
    } catch (err) {
      if (!(err instanceof OutOfStockError)) throw err;
      throw new OutOfStockError(item.productId, [{ path: `items.${i}`, message: `Not enough ${item.nameSnapshot} left for that day` }]);
    }
  }

  await tx.insert(orderEvents).values({
    orderId,
    type: "created",
    actorType: "customer",
    actorId: customer.id,
    data: { source: "web" },
    at: now,
  });
  await writeOutbox(
    tx,
    orderId,
    createdMessages({
      order: order!,
      items,
      mapUrl: location.mapUrl,
      customerPhone: customer.phone,
      settings,
      ownerEmailsEnv: env.OWNER_EMAILS,
    }),
    now,
  );

  return { order: toView(order!, items, settings.customer_cancel, await leadMinutesOf(tx, location.id), now), statusToken: token };
}

// ---------- owner and system changes (Rules 1, 2, 13, 24) ----------

/** Runs `fn` on the locked order in one transaction, then writes the messages it returns. */
async function change(
  where: { id: string } | { number: string },
  opts: OrderServiceOptions,
  fn: (tx: DbOrTx, order: OrderRow, settings: OwnerSettings, now: Date) => Promise<{ order: OrderRow; messages: (ctx: MessageContext) => OutboxMessage[] }>,
): Promise<OrderView> {
  const { db = getDb(), now = new Date(), env = process.env } = opts;
  return db.transaction(async (tx) => {
    const locked = await lockOrder(tx, where);
    const settings = await getOwnerSettings({ db: tx });
    const { order, messages } = await fn(tx, locked, settings, now);
    const ctx = await messageContext(tx, order, settings, env);
    await writeOutbox(tx, order.id, messages(ctx), now);
    return toView(order, ctx.items, settings.customer_cancel, await leadMinutesOf(tx, order.locationId), now);
  });
}

export interface ConfirmInput {
  /** Pickup time the owner sets; default the slot the customer asked for. Must be inside a published window. */
  pickupAt?: Date;
  /** Lines the owner cannot supply: marked unavailable, their stock released, not charged. */
  unavailableItemIds?: string[];
  actor: OrderActor;
}

/**
 * pending -> confirmed: deducts the held stock, releases unavailable lines, recomputes the estimate, sets the
 * pickup time, and emails the customer.
 */
export function confirmOrder(orderId: string, input: ConfirmInput, opts: OrderServiceOptions = {}): Promise<OrderView> {
  return change({ id: orderId }, opts, async (tx, order, _settings, now) => {
    if (!canTransition(order.status, "confirmed")) throw new InvalidTransitionError(order.status, "confirmed");
    const items = await itemsOf(tx, order.id);
    const unavailable = new Set(input.unavailableItemIds ?? []);
    const problems: ErrorDetail[] = [];
    if ([...unavailable].some((id) => !items.some((i) => i.id === id))) {
      problems.push({ path: "unavailableItemIds", message: "Not a line of this order" });
    } else if (items.every((i) => unavailable.has(i.id))) {
      problems.push({ path: "unavailableItemIds", message: "No line left to confirm: decline the order instead" });
    }
    // The default (the requested slot) is checked too: the owner may have unpublished it or closed the day since.
    const pickupAt = input.pickupAt ?? order.requestedSlotAt!;
    if (!(await isPickupTimeOpen(tx, order.locationId, pickupAt))) {
      problems.push({ path: "pickupAt", message: "Choose a time inside a published pickup window on an open day" });
    }
    if (problems.length) throw new ValidationError(problems);

    // Stock: lock all of this order's pools once (id order), then release and deduct.
    await lockPoolsOfLines(tx, items.map((i) => i.id));
    if (unavailable.size) {
      await tx
        .update(orderItems)
        .set({ availability: "unavailable", updatedAt: now })
        .where(and(eq(orderItems.orderId, order.id), inArray(orderItems.id, [...unavailable])));
      await releaseLines(tx, [...unavailable]);
    }
    await deductHeld(tx, items.filter((i) => !unavailable.has(i.id)).map((i) => i.id));

    const estimate = orderEstimate(items.map((i) => ({ lineEstCents: i.lineEstCents, available: !unavailable.has(i.id) })));
    const updated = await transition(
      tx,
      order,
      "confirmed",
      input.actor,
      now,
      { pickupAt, confirmedAt: now, ...estimate },
      { pickupAt: pickupAt.toISOString(), unavailableItemIds: [...unavailable] },
    );
    return { order: updated, messages: confirmedMessages };
  });
}

/** pending -> declined: releases the held stock and emails the customer the reason. */
export function declineOrder(
  orderId: string,
  input: { reason?: string | null; actor: OrderActor },
  opts: OrderServiceOptions = {},
): Promise<OrderView> {
  return change({ id: orderId }, opts, async (tx, order, _settings, now) => {
    const reason = cleanReason(input.reason);
    if (!canTransition(order.status, "declined")) throw new InvalidTransitionError(order.status, "declined");
    await releaseLines(tx, (await itemsOf(tx, order.id)).map((i) => i.id));
    const updated = await transition(tx, order, "declined", input.actor, now, { statusReason: reason, closedAt: now }, { reason });
    return { order: updated, messages: (ctx) => declinedMessages(ctx, reason) };
  });
}

async function cancelInTx(tx: DbOrTx, order: OrderRow, by: "customer" | "owner", reason: string | null, actor: OrderActor, now: Date) {
  if (!canTransition(order.status, "cancelled")) throw new InvalidTransitionError(order.status, "cancelled");
  await releaseLines(tx, (await itemsOf(tx, order.id)).map((i) => i.id));
  const updated = await transition(tx, order, "cancelled", actor, now, { statusReason: reason, closedAt: now }, { by, reason });
  return { order: updated, messages: (ctx: MessageContext) => cancelledMessages(ctx, by, reason) };
}

/** Owner or staff cancel of any order before pickup (Guardrail 3): gives the stock back, tells customer and owner. */
export function cancelOrder(
  orderId: string,
  input: { reason?: string | null; actor: OrderActor },
  opts: OrderServiceOptions = {},
): Promise<OrderView> {
  return change({ id: orderId }, opts, (tx, order, _settings, now) => cancelInTx(tx, order, "owner", cleanReason(input.reason), input.actor, now));
}

/**
 * Customer cancel from the account (verified email) or the status page (`statusToken`), allowed only as
 * `customer_cancel` says right now. Wrong customer or token -> NOT_FOUND. Cancelling twice returns the order.
 */
export function cancelOrderAsCustomer(
  number: string,
  auth: { account: CustomerAccount } | { statusToken: string },
  input: { reason?: string | null } = {},
  opts: OrderServiceOptions = {},
): Promise<OrderView> {
  return change({ number }, opts, async (tx, order, settings, now) => {
    if (!ownsOrder(order, auth)) throw new NotFoundError();
    // A second tap after a successful cancel shows the cancelled order instead of an error.
    if (order.status === "cancelled") return { order, messages: () => [] };
    if (!customerCanCancel(order, settings.customer_cancel, await leadMinutesOf(tx, order.locationId), now)) {
      throw new CancelNotAllowedError();
    }
    return cancelInTx(tx, order, "customer", cleanReason(input.reason), { type: "customer", id: order.customerId! }, now);
  });
}

/** The account's verified email, as stored (lower-case, trimmed). */
const accountEmail = (account: CustomerAccount) => account.email.trim().toLowerCase();

function ownsOrder(order: OrderRow, auth: { account: CustomerAccount } | { statusToken: string }): boolean {
  if ("account" in auth) return order.customerEmail !== null && order.customerEmail === accountEmail(auth.account);
  return tokensEqual(hashToken(auth.statusToken), order.publicTokenHash);
}

/** confirmed -> ready. */
export function markReady(orderId: string, input: { actor: OrderActor }, opts: OrderServiceOptions = {}): Promise<OrderView> {
  return change({ id: orderId }, opts, async (tx, order, _settings, now) => ({
    order: await transition(tx, order, "ready", input.actor, now),
    messages: () => [],
  }));
}

/** ready -> picked_up, paid at pickup; the owner may record how (Rule 26). */
export function markPickedUp(
  orderId: string,
  input: { paymentMethod?: PaymentMethod; actor: OrderActor },
  opts: OrderServiceOptions = {},
): Promise<OrderView> {
  return change({ id: orderId }, opts, async (tx, order, _settings, now) => ({
    order: await transition(
      tx,
      order,
      "picked_up",
      input.actor,
      now,
      { paymentStatus: "paid_at_pickup", paymentMethod: input.paymentMethod ?? null, closedAt: now },
      { paymentMethod: input.paymentMethod ?? null },
    ),
    messages: () => [],
  }));
}

/**
 * Rule 10: every `pending` order whose slot start has passed becomes `expired`, releases its stock and emails
 * the customer. One transaction per order; rows another transaction holds are skipped and picked up next
 * pass. Safe to run twice. Returns how many orders expired.
 */
export async function expireDueOrders(opts: OrderServiceOptions & { limit?: number } = {}): Promise<number> {
  const { db = getDb(), now = new Date(), env = process.env, limit = 50 } = opts;
  const due = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.status, "pending"), lte(orders.requestedSlotAt, now)))
    .orderBy(asc(orders.requestedSlotAt))
    .limit(limit);
  let expired = 0;
  for (const { id } of due) {
    const done = await db.transaction(async (tx) => {
      const [order] = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.id, id), eq(orders.status, "pending"), lte(orders.requestedSlotAt, now)))
        .for("update", { skipLocked: true });
      if (!order) return false;
      const settings = await getOwnerSettings({ db: tx });
      await releaseLines(tx, (await itemsOf(tx, order.id)).map((i) => i.id));
      const updated = await transition(tx, order, "expired", { type: "system" }, now, { closedAt: now });
      await writeOutbox(tx, order.id, expiredMessages(await messageContext(tx, updated, settings, env)), now);
      return true;
    });
    if (done) expired += 1;
  }
  return expired;
}

// ---------- reads (Rule 20, Decision 4) ----------

/** Status page (`/orders/{number}?t=`): unknown number and wrong token give the same NOT_FOUND. */
export async function getOrderForStatusPage(number: string, token: string, opts: OrderServiceOptions = {}): Promise<OrderView> {
  const { db = getDb(), now = new Date() } = opts;
  const [order] = await db.select().from(orders).where(eq(orders.number, number));
  if (!order || !ownsOrder(order, { statusToken: token })) throw new NotFoundError();
  return viewOf(db, order, now);
}

/** One order of the signed-in customer (Rule 19: its email matches); anything else -> NOT_FOUND. */
export async function getCustomerOrder(account: CustomerAccount, number: string, opts: OrderServiceOptions = {}): Promise<OrderView> {
  const { db = getDb(), now = new Date() } = opts;
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.number, number), eq(orders.customerEmail, accountEmail(account))));
  if (!order) throw new NotFoundError();
  return viewOf(db, order, now);
}

const encodeCursor = (o: { createdAt: Date; id: string }) => Buffer.from(`${o.createdAt.toISOString()}|${o.id}`).toString("base64url");

function decodeCursor(cursor: string): { createdAt: Date; id: string } | null {
  const [at, id] = Buffer.from(cursor, "base64url").toString().split("|");
  const createdAt = new Date(at ?? "");
  return id && /^[0-9a-f-]{36}$/.test(id) && Number.isFinite(createdAt.getTime()) ? { createdAt, id } : null;
}

/** The signed-in customer's orders (Rule 19: placed with the verified email), newest first, `limit` per page. */
export async function listCustomerOrders(
  account: CustomerAccount,
  page: { cursor?: string; limit?: number } = {},
  opts: OrderServiceOptions = {},
): Promise<MyOrdersResponse> {
  const { db = getDb() } = opts;
  const limit = Math.min(Math.max(page.limit ?? 20, 1), 50);
  const after = page.cursor ? decodeCursor(page.cursor) : null;
  if (page.cursor && !after) throw new ValidationError([{ path: "cursor", message: "Invalid cursor" }]);
  const rows = await db
    .select({
      order: orders,
      // Written out in full: inside a subquery Drizzle would leave the columns unqualified.
      itemCount: sql<number>`(select count(*)::int from "order_items" oi where oi."order_id" = "orders"."id")`,
    })
    .from(orders)
    .where(
      and(
        eq(orders.customerEmail, accountEmail(account)),
        after
          ? or(lt(orders.createdAt, after.createdAt), and(eq(orders.createdAt, after.createdAt), lt(orders.id, after.id)))
          : undefined,
      ),
    )
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(limit + 1);
  const pageRows = rows.slice(0, limit);
  return {
    orders: pageRows.map(({ order, itemCount }) => ({
      number: order.number,
      status: order.status,
      locationName: order.locationName,
      requestedSlot: orderTime(order.requestedSlotAt ?? order.createdAt),
      pickup: order.pickupAt ? orderTime(order.pickupAt) : null,
      estTotalCents: order.estTotalCents,
      hasAskForPrice: order.hasAskForPrice,
      itemCount,
      createdAt: order.createdAt.toISOString(),
    })),
    nextCursor: rows.length > limit ? encodeCursor(pageRows.at(-1)!.order) : null,
  };
}
