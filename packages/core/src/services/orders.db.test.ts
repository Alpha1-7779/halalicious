// Orders service against a real Postgres (spec Rules 1-13, acceptance criteria). Skipped without TEST_DATABASE_URL.
// Fixtures are invented: "Jane Example", @example.com, 480-555-01xx.

import { CheckoutRequest, OrderView, type IsoDate } from "@halalicious/contracts";
import { and, eq, inArray, like, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db, DbOrTx } from "../db/client";
import {
  categories,
  customers,
  locationClosedDates,
  locationPickupRules,
  locationProducts,
  locations,
  optionGroups,
  orderEvents,
  orderItems,
  orderNumberCounters,
  orders,
  outbox,
  pickupWindows,
  productOptionGroups,
  products,
  settings,
  stockEntries,
  stockMovements,
  WEEKDAYS,
  type WeeklyHours,
} from "../db/schema";
import { openTestDb, TEST_DATABASE_URL, withCommittedFixtures, withRollback } from "../db/test-db";
import {
  CancelNotAllowedError,
  ForbiddenError,
  IdempotencyConflictError,
  InvalidTransitionError,
  NotFoundError,
  OutOfStockError,
  RateLimitedError,
  SlotClosedError,
  ValidationError,
} from "./errors";
import { hashToken, MissingLinkSecretError } from "./links";
import {
  cancelOrder,
  cancelOrderAsCustomer,
  confirmOrder,
  createOrder,
  declineOrder,
  expireDueOrders,
  getCustomerOrder,
  getOrderForStatusPage,
  listCustomerOrders,
  markPickedUp,
  markReady,
} from "./orders";
import { availableHundredths, stockWeekStart } from "./stock";

/** Thu 2026-12-10, 10:00 Arizona. */
const NOW = new Date("2026-12-10T17:00:00Z");
/** Sat 2026-12-12: a published window 10:00-16:00 Arizona. */
const SAT: IsoDate = "2026-12-12";
const SLOT_1030 = "2026-12-12T17:30:00.000Z";
const SLOT_1100 = "2026-12-12T18:00:00.000Z";
const ENV = { ORDER_LINK_SECRET: "test-only-order-link-secret-0123456789", OWNER_EMAILS: "owner@example.com" };
const staff = { type: "staff", id: "00000000-0000-4000-8000-000000000001" } as const;

const CLOSED_WEEK = Object.fromEntries(WEEKDAYS.map((d) => [d, { open: false, from: "00:00", to: "00:00" }])) as WeeklyHours;

let plu = 700000 + Math.floor(Math.random() * 90000);

/** A location with a Saturday window, goat (lb, curry cut option), a pack item and an Ask-for-price item. */
async function fixture(tx: DbOrTx, tag: string, o: { date?: IsoDate; maxPerSlot?: number } = {}) {
  const locationId = `ord-${tag}`;
  await tx.insert(locations).values({
    id: locationId,
    kind: "truck",
    name: `Chandler ${tag}`,
    address: "1 Example St",
    city: "Chandler",
    state: "AZ",
    zip: "85225",
    mapUrl: "https://maps.example.com/chandler",
    confirmed: true,
  });
  await tx.insert(locationPickupRules).values({
    locationId,
    weeklyHours: CLOSED_WEEK,
    slotMinutes: 30,
    leadMinutes: 60,
    daysAhead: 7,
    maxPerSlot: o.maxPerSlot ?? 0,
  });
  await tx.insert(pickupWindows).values({ locationId, date: o.date ?? SAT, startsAt: "10:00:00", endsAt: "16:00:00" });
  const [category] = await tx.insert(categories).values({ slug: `ord-${tag}`, name: "Order test" }).returning();
  const cut = `cut-${tag}`;
  await tx.insert(optionGroups).values({ id: cut, label: "Cut", choices: ["Curry cut", "Whole"] });
  const product = async (name: string, unit: "lb" | "pack", priceCents: number | null) => {
    const [p] = await tx
      .insert(products)
      .values({
        plu: plu++,
        categoryId: category!.id,
        name,
        unit,
        priceCents,
        minQty: unit === "lb" ? "0.5" : "1",
        stepQty: unit === "lb" ? "0.5" : "1",
      })
      .returning();
    await tx.insert(locationProducts).values({ locationId, productId: p!.id });
    return p!;
  };
  const goat = await product(`Goat ${tag}`, "lb", 1299);
  const pack = await product(`Samosa pack ${tag}`, "pack", 899);
  const ask = await product(`Lamb shank ${tag}`, "lb", null);
  await tx.insert(productOptionGroups).values({ productId: goat.id, groupId: cut });

  /** A stock pool for the slot's week with `supply` in the product's unit. */
  const pool = async (productId: string, supply: string, date: IsoDate = o.date ?? SAT) => {
    const [entry] = await tx
      .insert(stockEntries)
      .values({ productId, weekStart: stockWeekStart(date, "mon"), scope: "global", count: supply })
      .returning();
    await tx.insert(stockMovements).values({ entryId: entry!.id, qty: supply, reason: "set" });
    return entry!;
  };

  const request = (over: Record<string, unknown> = {}): CheckoutRequest =>
    CheckoutRequest.parse({
      locationId,
      slotStartsAt: SLOT_1030,
      customer: { name: "Jane Example", phone: "(480) 555-0101", email: "jane@example.com" },
      items: [
        { productId: goat.id, qty: 1.5, options: { [cut]: "Curry cut" } },
        { productId: pack.id, qty: 1 },
      ],
      turnstileToken: "test",
      ...over,
    });
  return { locationId, cut, goat, pack, ask, pool, request };
}

let keyN = 0;
const key = () => `test-key-${Date.now()}-${keyN++}`.padEnd(20, "x");

async function setSetting(tx: DbOrTx, k: string, value: unknown) {
  await tx.insert(settings).values({ key: k, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}

async function outboxOf(tx: DbOrTx, orderId: string) {
  return tx.select().from(outbox).where(eq(outbox.orderId, orderId));
}

describe.skipIf(!TEST_DATABASE_URL)("orders service (Postgres)", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(async () => {
    ({ db, close } = await openTestDb());
  });
  afterAll(async () => {
    await close?.();
  });

  /**
   * Rolled back after each test; starts the order counters and settings fresh so numbers and defaults are
   * predictable. The settings table is locked first, before this transaction holds anything else: other test
   * files seed settings in parallel transactions, and writing the same keys in a different order would deadlock.
   */
  const rolledBack = (fn: (tx: DbOrTx) => Promise<void>) =>
    withRollback(db, async (tx) => {
      await tx.execute(sql`lock table ${settings} in share row exclusive mode`);
      await tx.delete(settings);
      await tx.delete(orderNumberCounters).where(inArray(orderNumberCounters.year, [2026, 2027]));
      await fn(tx);
    });

  const place = (tx: DbOrTx, request: CheckoutRequest, over: { now?: Date; env?: typeof ENV; idempotencyKey?: string } = {}) =>
    createOrder(request, { db: tx, now: over.now ?? NOW, env: over.env ?? ENV, idempotencyKey: over.idempotencyKey ?? key() });

  const orderRow = async (tx: DbOrTx, number: string) => (await tx.select().from(orders).where(eq(orders.number, number)))[0]!;

  // ---------- create ----------

  describe("createOrder", () => {
    it("places 1½ lb goat (curry cut) + 1 pack: pending, database prices, stock held, three outbox rows", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "a");
        const goatPool = await f.pool(f.goat.id, "10");
        const { order, statusToken } = await place(tx, f.request());

        expect(OrderView.parse(order)).toBeTruthy();
        expect(order).toMatchObject({
          number: "26-0001",
          status: "pending",
          estTotalCents: 1949 + 899,
          hasAskForPrice: false,
          paymentStatus: "unpaid",
          canCancel: false, // customer_cancel default call_only
          requestedSlot: { startsAt: SLOT_1030, label: "Sat, Dec 12, 10:30 AM" },
          location: { id: f.locationId, address: "1 Example St, Chandler, AZ 85225" },
        });
        expect(order.items.map((i) => [i.name, i.qty, i.unitPriceCents, i.lineEstCents, i.options])).toEqual([
          [f.goat.name, 1.5, 1299, 1949, { [f.cut]: "Curry cut" }],
          [f.pack.name, 1, 899, 899, {}],
        ]);
        // 10 lb at 90 % = 9 lb sellable, 1.5 lb held.
        expect(await availableHundredths(tx, goatPool, "lb", 90)).toBe(750);

        const row = await orderRow(tx, "26-0001");
        expect(row.publicTokenHash).toBe(hashToken(statusToken));
        expect(row).toMatchObject({ customerName: "Jane Example", customerEmail: "jane@example.com", source: "web" });
        const msgs = await outboxOf(tx, row.id);
        expect(msgs.map((m) => [m.eventType, m.channel, m.recipient]).sort()).toEqual([
          ["order.created", "email", "jane@example.com"],
          ["order.created", "email", "owner@example.com"],
          ["order.created", "telegram", "owner"],
        ]);
        const events = await tx.select().from(orderEvents).where(eq(orderEvents.orderId, row.id));
        expect(events.map((e) => [e.type, e.actorType])).toEqual([["created", "customer"]]);
      });
    });

    it("never stores a token or link in the outbox, and Telegram gets no email", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "b");
        const { statusToken } = await place(tx, f.request());
        const msgs = await outboxOf(tx, (await orderRow(tx, "26-0001")).id);
        for (const m of msgs) {
          const json = JSON.stringify(m.payload);
          expect(json).not.toContain(statusToken);
          expect(json).not.toMatch(/\?t=|https?:\/\/[^"]*\/orders\//);
        }
        const telegram = msgs.find((m) => m.channel === "telegram")!;
        expect(JSON.stringify(telegram.payload)).not.toContain("jane@example.com");
        expect(telegram.payload).toMatchObject({ customer: { name: "Jane Example", phone: "+14805550101" } });
      });
    });

    it("ignores a price sent by the browser", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "c");
        const tampered = { ...f.request(), items: [{ productId: f.goat.id, qty: 2, options: {}, priceCents: 1, lineEstCents: 1 }] };
        const { order } = await place(tx, tampered as unknown as CheckoutRequest);
        expect(order.items[0]).toMatchObject({ unitPriceCents: 1299, lineEstCents: 2598 });
        expect(order.estTotalCents).toBe(2598);
      });
    });

    it("charges an active special and leaves Ask-for-price lines out of the estimate", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "d");
        await tx
          .update(products)
          .set({ specialPriceCents: 999, specialStartsAt: new Date("2026-12-01T00:00:00Z"), specialEndsAt: new Date("2026-12-20T00:00:00Z") })
          .where(eq(products.id, f.goat.id));
        const { order } = await place(tx, f.request({ items: [{ productId: f.goat.id, qty: 1 }, { productId: f.ask.id, qty: 2 }] }));
        expect(order.items.map((i) => [i.unitPriceCents, i.lineEstCents])).toEqual([[999, 999], [null, null]]);
        expect(order).toMatchObject({ estTotalCents: 999, hasAskForPrice: true });
      });
    });

    it("rejects 1.25 lb, an unknown option or choice, and an item the location does not sell (VALIDATION)", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "e");
        const other = await fixture(tx, "e2");
        const err = await place(
          tx,
          f.request({
            items: [
              { productId: f.goat.id, qty: 1.25 },
              { productId: f.goat.id, qty: 1, options: { [f.cut]: "Diced" } },
              { productId: f.goat.id, qty: 1, options: { bone: "Boneless" } },
              { productId: other.goat.id, qty: 1 },
            ],
          }),
        ).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(ValidationError);
        expect((err as ValidationError).details?.map((d) => d.path)).toEqual([
          "items.0.qty",
          `items.1.options.${f.cut}`,
          "items.2.options.bone",
          "items.3.productId",
        ]);
        expect(await tx.select().from(orders).where(eq(orders.locationId, f.locationId))).toEqual([]);
      });
    });

    it("refuses an unpublished slot, a slot past its cut-off and a hidden location (SLOT_CLOSED)", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "f");
        await expect(place(tx, f.request({ slotStartsAt: "2026-12-13T17:30:00Z" }))).rejects.toBeInstanceOf(SlotClosedError);
        // 9:45 Arizona on Saturday: 10:30 is inside the 60-minute lead time.
        await expect(place(tx, f.request(), { now: new Date("2026-12-12T16:45:00Z") })).rejects.toBeInstanceOf(SlotClosedError);
        await expect(place(tx, f.request({ slotStartsAt: "2026-12-12T17:40:00Z" }))).rejects.toBeInstanceOf(SlotClosedError);
        await tx.update(locations).set({ hidden: true }).where(eq(locations.id, f.locationId));
        await expect(place(tx, f.request())).rejects.toMatchObject({ code: "LOCATION_NOT_FOUND" });
      });
    });

    it("counts pending, confirmed and ready orders against max_per_slot; a cancelled one frees the place", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "g", { maxPerSlot: 1 });
        const first = await place(tx, f.request());
        const second = f.request({ customer: { name: "Sam Example", phone: "480-555-0102", email: "sam@example.com" } });
        await expect(place(tx, second)).rejects.toBeInstanceOf(SlotClosedError);
        await expect(place(tx, f.request({ slotStartsAt: SLOT_1100 }))).resolves.toBeTruthy();
        await cancelOrder((await orderRow(tx, first.order.number)).id, { actor: staff }, { db: tx, now: NOW, env: ENV });
        await expect(place(tx, second)).resolves.toMatchObject({ order: { status: "pending" } });
      });
    });

    it("returns the same order and token for a repeated Idempotency-Key; another phone with that key conflicts", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "h");
        const k = key();
        const a = await place(tx, f.request(), { idempotencyKey: k });
        const b = await place(tx, f.request(), { idempotencyKey: k });
        expect(b.order.number).toBe(a.order.number);
        expect(b.statusToken).toBe(a.statusToken);
        expect(await tx.select().from(orders).where(eq(orders.locationId, f.locationId))).toHaveLength(1);
        const other = f.request({ customer: { name: "Sam Example", phone: "480-555-0102", email: "sam@example.com" } });
        await expect(place(tx, other, { idempotencyKey: k })).rejects.toBeInstanceOf(IdempotencyConflictError);
      });
    });

    it("refuses a reused Idempotency-Key with a different basket, email or note (no silent replay)", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "h2");
        const k = key();
        await place(tx, f.request(), { idempotencyKey: k });
        const changed = [
          f.request({ items: [{ productId: f.goat.id, qty: 2, options: { [f.cut]: "Curry cut" } }, { productId: f.pack.id, qty: 1 }] }),
          f.request({ items: [{ productId: f.goat.id, qty: 1.5, options: { [f.cut]: "Whole" } }, { productId: f.pack.id, qty: 1 }] }),
          f.request({ items: [{ productId: f.goat.id, qty: 1.5, options: { [f.cut]: "Curry cut" } }] }),
          f.request({ customer: { name: "Jane Example", phone: "(480) 555-0101", email: "jane2@example.com" } }),
          f.request({ note: "Please cut small" }),
        ];
        for (const request of changed) {
          await expect(place(tx, request, { idempotencyKey: k })).rejects.toBeInstanceOf(IdempotencyConflictError);
        }
        // The identical checkout still replays.
        await expect(place(tx, f.request(), { idempotencyKey: k })).resolves.toMatchObject({ order: { number: "26-0001" } });
      });
    });

    it("checks the slot with the time read after the slot lock (a wait can pass the cut-off)", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "cl");
        // First read: 9:00 Arizona Saturday (before the 9:30 cut-off). After the lock: 9:31.
        const times = [new Date("2026-12-12T16:00:00Z"), new Date("2026-12-12T16:31:00Z")];
        let calls = 0;
        const clock = () => times[Math.min(calls++, times.length - 1)]!;
        await expect(
          createOrder(f.request(), { db: tx, env: ENV, idempotencyKey: key(), clock }),
        ).rejects.toBeInstanceOf(SlotClosedError);
        expect(calls).toBeGreaterThanOrEqual(2);
      });
    });

    it("refuses the order after orders_per_phone_per_day orders from one phone that Arizona day (RATE_LIMITED)", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "i");
        await setSetting(tx, "orders_per_phone_per_day", 2);
        await place(tx, f.request());
        await place(tx, f.request({ slotStartsAt: SLOT_1100 }));
        await expect(place(tx, f.request())).rejects.toBeInstanceOf(RateLimitedError);
        // Next Arizona day (Fri 10:00): allowed again.
        await expect(place(tx, f.request(), { now: new Date("2026-12-11T17:00:00Z") })).resolves.toBeTruthy();
      });
    });

    it("counts the daily limit on the Arizona day the order is stamped with, even across midnight", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "i2");
        await setSetting(tx, "orders_per_phone_per_day", 1);
        // One order already on Saturday 00:00:30 Arizona.
        await place(tx, f.request(), { now: new Date("2026-12-12T07:00:30Z") });
        // Checkout starts Friday 23:59 Arizona, the slot lock is passed at Saturday 00:01.
        const times = [new Date("2026-12-12T06:59:00Z"), new Date("2026-12-12T07:01:00Z")];
        let calls = 0;
        const clock = () => times[Math.min(calls++, times.length - 1)]!;
        await expect(
          createOrder(f.request({ slotStartsAt: SLOT_1100 }), { db: tx, env: ENV, idempotencyKey: key(), clock }),
        ).rejects.toBeInstanceOf(RateLimitedError);
      });
    });

    it("refuses a blocked customer (FORBIDDEN)", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "j");
        await tx.insert(customers).values({ name: "Jane Example", phone: "+14805550101", blockedAt: NOW });
        await expect(place(tx, f.request())).rejects.toBeInstanceOf(ForbiddenError);
      });
    });

    it("never replaces a stored customer email; the order keeps the email typed for it", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "k");
        await tx.insert(customers).values({ name: "Jane Example", phone: "+14805550101", email: "jane@example.com" });
        const other = f.request({ customer: { name: "Someone Else", phone: "480-555-0101", email: "someone@example.com" } });
        const { order } = await place(tx, other);
        const [customer] = await tx.select().from(customers).where(eq(customers.phone, "+14805550101"));
        expect(customer!.email).toBe("jane@example.com");
        const row = await orderRow(tx, order.number);
        expect(row.customerEmail).toBe("someone@example.com");
        const toCustomer = (await outboxOf(tx, row.id)).filter((m) => m.recipient !== "owner" && m.recipient !== "owner@example.com");
        expect(toCustomer.map((m) => m.recipient)).toEqual(["someone@example.com"]);
      });
    });

    it("writes nothing when a line is out of stock, and names the line (OUT_OF_STOCK)", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "l");
        await f.pool(f.goat.id, "1"); // 0.9 lb sellable
        const err = await place(tx, f.request()).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(OutOfStockError);
        expect((err as OutOfStockError).details).toEqual([{ path: "items.0", message: `Not enough ${f.goat.name} left for that day` }]);
        expect(await tx.select().from(orders).where(eq(orders.locationId, f.locationId))).toEqual([]);
        expect(await tx.select().from(orderNumberCounters).where(eq(orderNumberCounters.year, 2026))).toEqual([]);
      });
    });

    it("sends owner mail to notify_emails and skips Telegram when it is off", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "m");
        await setSetting(tx, "notify_emails", ["a@example.com", "b@example.com"]);
        await setSetting(tx, "telegram_enabled", false);
        await place(tx, f.request());
        const msgs = await outboxOf(tx, (await orderRow(tx, "26-0001")).id);
        expect(msgs.map((m) => m.recipient).sort()).toEqual(["a@example.com", "b@example.com", "jane@example.com"]);
      });
    });

    it("refuses to start without ORDER_LINK_SECRET", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "n");
        await expect(place(tx, f.request(), { env: { ...ENV, ORDER_LINK_SECRET: "short" } })).rejects.toBeInstanceOf(MissingLinkSecretError);
        expect(await tx.select().from(orders).where(eq(orders.locationId, f.locationId))).toEqual([]);
      });
    });

    it("numbers by the Arizona year: 11:30 PM Dec 31 is 26-, the first order of 2027 is 27-0001", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "o", { date: "2027-01-02" });
        const slot = "2027-01-02T17:30:00Z";
        const lastOf2026 = await place(tx, f.request({ slotStartsAt: slot }), { now: new Date("2027-01-01T06:30:00Z") });
        expect(lastOf2026.order.number).toBe("26-0001");
        const first2027 = await place(tx, f.request({ slotStartsAt: "2027-01-02T18:00:00Z" }), { now: new Date("2027-01-01T07:30:00Z") });
        expect(first2027.order.number).toBe("27-0001");
      });
    });
  });

  // ---------- transitions ----------

  describe("transitions", () => {
    /** Places one order with a 10 lb goat pool and returns its id and the pool. */
    const placed = async (tx: DbOrTx, tag: string) => {
      const f = await fixture(tx, tag);
      const pool = await f.pool(f.goat.id, "10");
      const created = await place(tx, f.request());
      const row = await orderRow(tx, created.order.number);
      return { f, pool, id: row.id, number: row.number, token: created.statusToken };
    };
    const opts = (tx: DbOrTx, now = NOW) => ({ db: tx, now, env: ENV });
    const templates = async (tx: DbOrTx, id: string) =>
      (await outboxOf(tx, id)).map((m) => (m.payload as { template: string }).template).filter((t) => !t.startsWith("order.created"));

    it("confirm deducts the hold (pool unchanged), sets the pickup time and emails the customer once", async () => {
      await rolledBack(async (tx) => {
        const o = await placed(tx, "p");
        const view = await confirmOrder(o.id, { actor: staff }, opts(tx));
        expect(view).toMatchObject({ status: "confirmed", pickup: { startsAt: SLOT_1030 } });
        expect(await availableHundredths(tx, o.pool, "lb", 90)).toBe(750);
        const moves = await tx.select().from(stockMovements).where(eq(stockMovements.entryId, o.pool.id));
        expect(moves.map((m) => [m.reason, m.qty]).sort()).toEqual([["deduct", "-1.50"], ["hold", "-1.50"], ["release", "1.50"], ["set", "10.00"]]);
        expect(await templates(tx, o.id)).toEqual(["order.confirmed"]);
        await expect(confirmOrder(o.id, { actor: staff }, opts(tx))).rejects.toBeInstanceOf(InvalidTransitionError);
        const events = await tx.select().from(orderEvents).where(eq(orderEvents.orderId, o.id));
        expect(events.map((e) => [e.type, e.actorType, e.actorId])).toContainEqual(["confirmed", "staff", staff.id]);
      });
    });

    it("confirm with an unavailable line releases it and recomputes the estimate; all lines unavailable is refused", async () => {
      await rolledBack(async (tx) => {
        const o = await placed(tx, "q");
        const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, o.id));
        const goatLine = items.find((i) => i.productId === o.f.goat.id)!;
        await expect(
          confirmOrder(o.id, { unavailableItemIds: items.map((i) => i.id), actor: staff }, opts(tx)),
        ).rejects.toBeInstanceOf(ValidationError);
        const view = await confirmOrder(o.id, { unavailableItemIds: [goatLine.id], actor: staff }, opts(tx));
        expect(view.estTotalCents).toBe(899);
        expect(view.items[0]).toMatchObject({ availability: "unavailable", lineEstCents: null });
        expect(await availableHundredths(tx, o.pool, "lb", 90)).toBe(900);
      });
    });

    it("confirm accepts another time inside a published window and refuses one outside", async () => {
      await rolledBack(async (tx) => {
        const o = await placed(tx, "r");
        await expect(
          confirmOrder(o.id, { pickupAt: new Date("2026-12-12T23:30:00Z"), actor: staff }, opts(tx)), // 16:30 Arizona
        ).rejects.toBeInstanceOf(ValidationError);
        const view = await confirmOrder(o.id, { pickupAt: new Date("2026-12-12T21:00:00Z"), actor: staff }, opts(tx));
        expect(view.pickup?.label).toBe("Sat, Dec 12, 2:00 PM");
      });
    });

    it("confirm refuses the requested slot once its window is unpublished or its day is closed", async () => {
      await rolledBack(async (tx) => {
        const unpublished = await placed(tx, "r2");
        await tx.delete(pickupWindows).where(eq(pickupWindows.locationId, unpublished.f.locationId));
        await expect(confirmOrder(unpublished.id, { actor: staff }, opts(tx))).rejects.toBeInstanceOf(ValidationError);
        expect(await availableHundredths(tx, unpublished.pool, "lb", 90)).toBe(750); // still only held

        const closed = await placed(tx, "r3");
        await tx.insert(locationClosedDates).values({ locationId: closed.f.locationId, date: SAT, reason: "Truck service" });
        await expect(confirmOrder(closed.id, { actor: staff }, opts(tx))).rejects.toBeInstanceOf(ValidationError);
        await expect(
          confirmOrder(closed.id, { pickupAt: new Date("2026-12-12T21:00:00Z"), actor: staff }, opts(tx)),
        ).rejects.toBeInstanceOf(ValidationError);
        expect((await orderRow(tx, closed.number)).status).toBe("pending");
      });
    });

    it("decline releases the hold and emails the reason", async () => {
      await rolledBack(async (tx) => {
        const o = await placed(tx, "s");
        const view = await declineOrder(o.id, { reason: "  Truck is not running that day  ", actor: staff }, opts(tx));
        expect(view).toMatchObject({ status: "declined", statusReason: "Truck is not running that day" });
        expect(await availableHundredths(tx, o.pool, "lb", 90)).toBe(900);
        expect(await templates(tx, o.id)).toEqual(["order.declined"]);
      });
    });

    it("owner cancel of a confirmed order gives the stock back and tells customer and owner", async () => {
      await rolledBack(async (tx) => {
        const o = await placed(tx, "t");
        await confirmOrder(o.id, { actor: staff }, opts(tx));
        await cancelOrder(o.id, { reason: "Customer called", actor: staff }, opts(tx));
        expect(await availableHundredths(tx, o.pool, "lb", 90)).toBe(900);
        expect((await templates(tx, o.id)).sort()).toEqual([
          "order.cancelled.customer",
          "order.cancelled.owner_email",
          "order.cancelled.owner_telegram",
          "order.confirmed",
        ]);
      });
    });

    it("ready -> picked up records payment; nothing moves out of a closed status", async () => {
      await rolledBack(async (tx) => {
        const o = await placed(tx, "u");
        await expect(markReady(o.id, { actor: staff }, opts(tx))).rejects.toBeInstanceOf(InvalidTransitionError);
        await confirmOrder(o.id, { actor: staff }, opts(tx));
        await markReady(o.id, { actor: staff }, opts(tx));
        const done = await markPickedUp(o.id, { paymentMethod: "zelle", actor: staff }, opts(tx));
        expect(done).toMatchObject({ status: "picked_up", paymentStatus: "paid_at_pickup" });
        await expect(cancelOrder(o.id, { actor: staff }, opts(tx))).rejects.toBeInstanceOf(InvalidTransitionError);
        await expect(declineOrder(o.id, { actor: staff }, opts(tx))).rejects.toBeInstanceOf(InvalidTransitionError);
      });
    });

    it("the owner can stop a ready order (stock comes back); the customer cannot cancel it online", async () => {
      await rolledBack(async (tx) => {
        const o = await placed(tx, "u2");
        await confirmOrder(o.id, { actor: staff }, opts(tx));
        await markReady(o.id, { actor: staff }, opts(tx));
        await setSetting(tx, "customer_cancel", "until_cutoff");
        await expect(
          cancelOrderAsCustomer(o.number, { statusToken: o.token }, {}, opts(tx, new Date("2026-12-11T17:00:00Z"))),
        ).rejects.toBeInstanceOf(CancelNotAllowedError);
        const view = await cancelOrder(o.id, { reason: "Owner stopped it", actor: staff }, opts(tx));
        expect(view).toMatchObject({ status: "cancelled", statusReason: "Owner stopped it" });
        expect(await availableHundredths(tx, o.pool, "lb", 90)).toBe(900);
        expect((await templates(tx, o.id)).filter((t) => t.startsWith("order.cancelled"))).toHaveLength(3);
      });
    });

    it("expires pending orders whose slot has started, releases stock, emails once; leaves confirmed ones", async () => {
      await rolledBack(async (tx) => {
        const o = await placed(tx, "v");
        const kept = await place(tx, o.f.request({ slotStartsAt: SLOT_1100 }));
        await confirmOrder((await orderRow(tx, kept.order.number)).id, { actor: staff }, opts(tx));
        const atSlot = new Date(SLOT_1030);
        expect(await expireDueOrders({ db: tx, now: new Date(atSlot.getTime() - 1), env: ENV })).toBe(0);
        expect(await expireDueOrders({ db: tx, now: new Date(SLOT_1100), env: ENV })).toBe(1);
        expect(await expireDueOrders({ db: tx, now: new Date(SLOT_1100), env: ENV })).toBe(0);
        expect((await orderRow(tx, o.number)).status).toBe("expired");
        expect((await orderRow(tx, kept.order.number)).status).toBe("confirmed");
        expect(await templates(tx, o.id)).toEqual(["order.expired"]);
        // 1.5 lb released; the confirmed order's 1.5 lb stays taken.
        expect(await availableHundredths(tx, o.pool, "lb", 90)).toBe(750);
      });
    });

    // ---------- customer cancel (customer_cancel, Guardrail 1) ----------

    it("customer cancel follows customer_cancel at the moment of the cancel", async () => {
      await rolledBack(async (tx) => {
        const o = await placed(tx, "w");
        const byToken = { statusToken: o.token };
        await expect(cancelOrderAsCustomer(o.number, byToken, {}, opts(tx))).rejects.toBeInstanceOf(CancelNotAllowedError);

        await setSetting(tx, "customer_cancel", "pending_only");
        expect((await getOrderForStatusPage(o.number, o.token, opts(tx))).canCancel).toBe(true);
        await confirmOrder(o.id, { actor: staff }, opts(tx));
        await expect(cancelOrderAsCustomer(o.number, byToken, {}, opts(tx))).rejects.toBeInstanceOf(CancelNotAllowedError);

        await setSetting(tx, "customer_cancel", "until_cutoff");
        // Cut-off 9:30 Arizona Saturday.
        await expect(
          cancelOrderAsCustomer(o.number, byToken, {}, opts(tx, new Date("2026-12-12T16:31:00Z"))),
        ).rejects.toBeInstanceOf(CancelNotAllowedError);
        const view = await cancelOrderAsCustomer(o.number, byToken, { reason: "Plans changed" }, opts(tx, new Date("2026-12-12T16:00:00Z")));
        expect(view).toMatchObject({ status: "cancelled", statusReason: "Plans changed", canCancel: false });
        expect(await availableHundredths(tx, o.pool, "lb", 90)).toBe(900);
        // A second tap shows the cancelled order and writes nothing more.
        const before = (await outboxOf(tx, o.id)).length;
        await expect(cancelOrderAsCustomer(o.number, byToken, {}, opts(tx))).resolves.toMatchObject({ status: "cancelled" });
        expect(await outboxOf(tx, o.id)).toHaveLength(before);
      });
    });

    it("customer cancel with a wrong token or from another account is NOT_FOUND", async () => {
      await rolledBack(async (tx) => {
        const o = await placed(tx, "x");
        await setSetting(tx, "customer_cancel", "pending_only");
        await expect(cancelOrderAsCustomer(o.number, { statusToken: "x".repeat(43) }, {}, opts(tx))).rejects.toBeInstanceOf(NotFoundError);
        await expect(
          cancelOrderAsCustomer(o.number, { account: { email: "sam@example.com" } }, {}, opts(tx)),
        ).rejects.toBeInstanceOf(NotFoundError);
        await expect(
          cancelOrderAsCustomer(o.number, { account: { email: " Jane@Example.com " } }, {}, opts(tx)),
        ).resolves.toMatchObject({ status: "cancelled" });
      });
    });
  });

  // ---------- reads ----------

  describe("reads", () => {
    it("status page needs the right token; unknown number and wrong token look the same", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "y");
        const { order, statusToken } = await place(tx, f.request());
        await expect(getOrderForStatusPage(order.number, statusToken, { db: tx, now: NOW })).resolves.toEqual(order);
        await expect(getOrderForStatusPage(order.number, statusToken.slice(0, -1) + (statusToken.endsWith("A") ? "B" : "A"), { db: tx })).rejects.toBeInstanceOf(NotFoundError);
        await expect(getOrderForStatusPage("26-9999", statusToken, { db: tx })).rejects.toBeInstanceOf(NotFoundError);
      });
    });

    it("a customer reads only their own orders, newest first, page by page", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "z");
        const numbers: string[] = [];
        for (const [i, slot] of [SLOT_1030, SLOT_1100, "2026-12-12T18:30:00.000Z"].entries()) {
          numbers.push((await place(tx, f.request({ slotStartsAt: slot }), { now: new Date(NOW.getTime() + i * 60_000) })).order.number);
        }
        const jane = { email: "jane@example.com" };
        const page1 = await listCustomerOrders(jane, { limit: 2 }, { db: tx });
        expect(page1.orders.map((o) => o.number)).toEqual([numbers[2], numbers[1]]);
        expect(page1.orders[0]).toMatchObject({ itemCount: 2, locationName: `Chandler z` });
        const page2 = await listCustomerOrders(jane, { limit: 2, cursor: page1.nextCursor! }, { db: tx });
        expect(page2).toMatchObject({ orders: [{ number: numbers[0] }], nextCursor: null });
        await expect(getCustomerOrder(jane, numbers[0]!, { db: tx })).resolves.toMatchObject({ number: numbers[0] });
        await expect(getCustomerOrder({ email: "sam@example.com" }, numbers[0]!, { db: tx })).rejects.toBeInstanceOf(NotFoundError);
      });
    });

    it("a phone match never puts someone else's order in an account (Rule 19)", async () => {
      await rolledBack(async (tx) => {
        const f = await fixture(tx, "zz");
        const janes = await place(tx, f.request());
        // Someone else types Jane's phone with their own email: same customer row, different order email.
        const other = await place(
          tx,
          f.request({ slotStartsAt: SLOT_1100, customer: { name: "Someone Else", phone: "480-555-0101", email: "someone@example.com" } }),
        );
        expect((await orderRow(tx, other.order.number)).customerId).toBe((await orderRow(tx, janes.order.number)).customerId);
        const jane = { email: "jane@example.com" };
        expect((await listCustomerOrders(jane, {}, { db: tx })).orders.map((o) => o.number)).toEqual([janes.order.number]);
        await expect(getCustomerOrder(jane, other.order.number, { db: tx })).rejects.toBeInstanceOf(NotFoundError);
        await setSetting(tx, "customer_cancel", "pending_only");
        await expect(
          cancelOrderAsCustomer(other.order.number, { account: jane }, {}, { db: tx, now: NOW, env: ENV }),
        ).rejects.toBeInstanceOf(NotFoundError);
      });
    });
  });

  // ---------- concurrency (committed rows, two real transactions) ----------

  describe("concurrency", () => {
    /** 2031, so the committed counter row never meets the rolled-back tests' 2026 counter. */
    const LATER = new Date("2031-03-05T17:00:00Z"); // Wed 10:00 Arizona
    const LATER_SAT: IsoDate = "2031-03-08";
    const LATER_SLOT = "2031-03-08T17:30:00.000Z";

    const committed = (o: { maxPerSlot?: number }, fn: (f: Awaited<ReturnType<typeof fixture>>) => Promise<void>) =>
      withCommittedFixtures(async () => {
        const tag = `c${Date.now() % 1_000_000}`;
        let f!: Awaited<ReturnType<typeof fixture>>;
        await db.transaction(async (tx) => {
          await tx.delete(orderNumberCounters).where(eq(orderNumberCounters.year, 2031));
          f = await fixture(tx, tag, { date: LATER_SAT, maxPerSlot: o.maxPerSlot });
        });
        try {
          await fn(f);
        } finally {
          const ids = (await db.select({ id: orders.id }).from(orders).where(eq(orders.locationId, f.locationId))).map((r) => r.id);
          const productIds = [f.goat.id, f.pack.id, f.ask.id];
          const entryIds = (await db.select({ id: stockEntries.id }).from(stockEntries).where(inArray(stockEntries.productId, productIds))).map((e) => e.id);
          if (entryIds.length) await db.delete(stockMovements).where(inArray(stockMovements.entryId, entryIds));
          await db.delete(stockEntries).where(inArray(stockEntries.productId, productIds));
          if (ids.length) {
            await db.delete(outbox).where(inArray(outbox.orderId, ids));
            await db.delete(orders).where(inArray(orders.id, ids));
          }
          await db.delete(customers).where(like(customers.phone, "+1480555019%"));
          await db.delete(products).where(inArray(products.id, productIds));
          await db.delete(optionGroups).where(eq(optionGroups.id, f.cut));
          await db.delete(categories).where(eq(categories.slug, `ord-${tag}`));
          await db.delete(locations).where(eq(locations.id, f.locationId));
          await db.delete(orderNumberCounters).where(eq(orderNumberCounters.year, 2031));
        }
      });

    const as = (f: Awaited<ReturnType<typeof fixture>>, n: number, over: Record<string, unknown> = {}) =>
      f.request({
        slotStartsAt: LATER_SLOT,
        customer: { name: `Guest ${n}`, phone: `480-555-019${n}`, email: `guest${n}@example.com` },
        ...over,
      });
    const run = (request: CheckoutRequest, idempotencyKey = key()) =>
      createOrder(request, { db, now: LATER, env: ENV, idempotencyKey });

    it("two orders at the same moment get consecutive numbers", () =>
      committed({}, async (f) => {
        const results = await Promise.all([run(as(f, 1)), run(as(f, 2))]);
        expect(results.map((r) => r.order.number).sort()).toEqual(["31-0001", "31-0002"]);
      }));

    it("two orders for the last place in a slot: exactly one gets it", () =>
      committed({ maxPerSlot: 1 }, async (f) => {
        const results = await Promise.allSettled([run(as(f, 3)), run(as(f, 4))]);
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        expect((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason).toBeInstanceOf(SlotClosedError);
      }));

    it("two orders for the last pound: exactly one gets it", () =>
      committed({}, async (f) => {
        await db.transaction((tx) => f.pool(f.goat.id, "1.2", LATER_SAT)); // 1.08 lb sellable
        const one = { items: [{ productId: f.goat.id, qty: 1 }] };
        const results = await Promise.allSettled([run(as(f, 5, one)), run(as(f, 6, one))]);
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        expect((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason).toBeInstanceOf(OutOfStockError);
      }));

    it("a double tap (same Idempotency-Key, in parallel) creates one order and answers both with it", () =>
      committed({}, async (f) => {
        const k = key();
        const [a, b] = await Promise.all([run(as(f, 7), k), run(as(f, 7), k)]);
        expect(a.order.number).toBe(b.order.number);
        expect(a.statusToken).toBe(b.statusToken);
        const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(orders).where(and(eq(orders.locationId, f.locationId)));
        expect(row?.n).toBe(1);
      }));
  });
});
