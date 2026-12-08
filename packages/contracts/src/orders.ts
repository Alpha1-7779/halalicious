// Orders: the cart kept in the browser, the checkout request, and the order as customers see it
// (status page, account). Business rules (repricing, stock, slots, transitions) live in core; these
// schemas only fix the shapes and reject input that can never be valid.

import { z } from "zod";
import { Cents } from "./money";
import { LocationId } from "./locations";
import { Unit } from "./catalog";
import { phoenixDate } from "./time";

// ---------- enums (same values as the database enums in packages/core/src/db/schema.ts) ----------

export const ORDER_STATUSES = ["pending", "confirmed", "ready", "picked_up", "declined", "expired", "cancelled"] as const;
export const OrderStatus = z.enum(ORDER_STATUSES);
export type OrderStatus = z.infer<typeof OrderStatus>;

/** Statuses after which nothing changes any more. */
export const CLOSED_ORDER_STATUSES = ["picked_up", "declined", "expired", "cancelled"] as const satisfies readonly OrderStatus[];

export const ORDER_SOURCES = ["web", "phone", "whatsapp", "walk_in", "pos", "api"] as const;
export const OrderSource = z.enum(ORDER_SOURCES);
export type OrderSource = z.infer<typeof OrderSource>;

export const PAYMENT_STATUSES = ["unpaid", "paid_at_pickup", "paid_online", "refunded"] as const;
export const PaymentStatus = z.enum(PAYMENT_STATUSES);
export type PaymentStatus = z.infer<typeof PaymentStatus>;

export const PAYMENT_METHODS = ["toast", "odoo", "cash", "card", "venmo", "zelle", "other"] as const;
export const PaymentMethod = z.enum(PAYMENT_METHODS);
export type PaymentMethod = z.infer<typeof PaymentMethod>;

/** Per line: `changed` = the owner changed it at confirm; `unavailable` = removed, not charged. */
export const ITEM_AVAILABILITIES = ["ok", "changed", "unavailable"] as const;
export const ItemAvailability = z.enum(ITEM_AVAILABILITIES);
export type ItemAvailability = z.infer<typeof ItemAvailability>;

// ---------- order numbers (spec decision 1) ----------

/** `YY-` plus four or more digits, e.g. `26-0001`, `26-10000`. */
export const OrderNumber = z.string().regex(/^[0-9]{2}-[0-9]{4,}$/, "expected an order number like 26-0001");
export type OrderNumber = z.infer<typeof OrderNumber>;

/** The year an order belongs to: the Arizona calendar year when it is created. */
export function orderYear(createdAt: Date): number {
  return Number(phoenixDate(createdAt).slice(0, 4));
}

/** formatOrderNumber(2026, 1) -> "26-0001"; the 10 000th order of 2026 -> "26-10000". */
export function formatOrderNumber(year: number, sequence: number): OrderNumber {
  if (!Number.isInteger(year) || year < 2000 || year > 2099) throw new RangeError(`order year out of range: ${year}`);
  if (!Number.isInteger(sequence) || sequence < 1) throw new RangeError(`order sequence must be a positive integer: ${sequence}`);
  return `${String(year % 100).padStart(2, "0")}-${String(sequence).padStart(4, "0")}`;
}

// ---------- shared field rules ----------

/** Largest quantity on one line (spec rule 5). */
export const MAX_LINE_QTY = 50;
/** Most lines in one cart or order. */
export const MAX_ORDER_LINES = 30;

/**
 * A line quantity in the product's unit. The product's own `minQty` and `stepQty` (½ lb steps, whole
 * pieces) are checked by the orders service, which knows the product.
 */
export const OrderQty = z.number().positive().max(MAX_LINE_QTY).multipleOf(0.01);

/** Chosen options: option group id -> choice, e.g. `{ cut: "Curry cut" }`. Checked against the product in core. */
export const ChosenOptions = z
  .record(z.string().min(1).max(40), z.string().min(1).max(80))
  .refine((o) => Object.keys(o).length <= 10, { message: "too many options" });
export type ChosenOptions = z.infer<typeof ChosenOptions>;

/**
 * US phone number, typed any common way ("(480) 555-0101", "480-555-0101", "+1 480 555 0101"),
 * returned as E.164 ("+14805550101"), the format the database stores.
 */
export function toE164Us(input: string): string | null {
  if (!/^[\d\s()+.-]*$/.test(input)) return null;
  let digits = input.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  // NANP: area code and exchange both start with 2-9.
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(digits)) return null;
  return `+1${digits}`;
}

export const UsPhone = z
  .string()
  .trim()
  .max(32)
  .transform((value, ctx) => {
    const e164 = toE164Us(value);
    if (e164 === null) {
      ctx.addIssue({ code: "custom", message: "expected a US phone number, e.g. (480) 555-0101" });
      return z.NEVER;
    }
    return e164;
  });

/** Trimmed, lower-case email (the database keeps emails lower-case). */
export const EmailAddress = z.string().trim().toLowerCase().pipe(z.email().max(254));

const PersonName = z.string().trim().min(1).max(80);
const Note = z.string().trim().max(500);

/** A time on the order: UTC instant plus its Arizona label ("Sat, Dec 12, 10:30 AM"). */
export const OrderTime = z.object({ startsAt: z.iso.datetime(), label: z.string() });
export type OrderTime = z.infer<typeof OrderTime>;

// ---------- cart (browser only: Zustand + localStorage) ----------

/**
 * One cart line. `name`, `unit` and `priceCents` are a display copy taken when the item was added; the
 * server ignores them and reprices at checkout (golden rule 6).
 */
export const CartLine = z.object({
  productId: z.uuid(),
  qty: OrderQty,
  options: ChosenOptions.default({}),
  name: z.string().max(120),
  unit: Unit,
  /** null = "Ask for price". */
  priceCents: Cents.nullable(),
});
export type CartLine = z.infer<typeof CartLine>;

/** The cart in localStorage. A version bump makes old carts start empty instead of breaking. */
export const Cart = z.object({
  version: z.literal(1),
  locationId: LocationId.nullable(),
  lines: z.array(CartLine).max(MAX_ORDER_LINES),
});
export type Cart = z.infer<typeof Cart>;

// ---------- checkout: POST /api/v1/orders ----------

/** One line as sent at checkout. Unknown keys (a price, a total) are dropped, never trusted. */
export const CheckoutItem = z.object({
  productId: z.uuid(),
  qty: OrderQty,
  options: ChosenOptions.default({}),
});
export type CheckoutItem = z.infer<typeof CheckoutItem>;

export const CheckoutCustomer = z.object({
  name: PersonName,
  phone: UsPhone,
  email: EmailAddress,
});
export type CheckoutCustomer = z.infer<typeof CheckoutCustomer>;

export const CheckoutRequest = z.object({
  locationId: LocationId,
  /** The chosen slot start (from `/slots`), UTC ISO instant. Rechecked in the create transaction. */
  slotStartsAt: z.iso.datetime(),
  customer: CheckoutCustomer,
  note: Note.optional(),
  items: z.array(CheckoutItem).min(1).max(MAX_ORDER_LINES),
  /** Cloudflare Turnstile response token, verified by the api before anything is written. */
  turnstileToken: z.string().min(1).max(2048),
});
export type CheckoutRequest = z.infer<typeof CheckoutRequest>;

/** `Idempotency-Key` header: one per checkout attempt, so a double tap creates one order. */
export const IdempotencyKey = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/, "expected 16-128 letters, digits, - or _");
export type IdempotencyKey = z.infer<typeof IdempotencyKey>;

// ---------- the order as the customer sees it ----------

export const OrderLine = z.object({
  name: z.string(),
  unit: Unit,
  qty: z.number().positive(),
  options: z.record(z.string(), z.string()),
  /** Price per unit at order time; null = "Ask for price" (priced at pickup). */
  unitPriceCents: Cents.nullable(),
  /** round(unit price x qty); null when priced at pickup or unavailable. */
  lineEstCents: Cents.nullable(),
  availability: ItemAvailability,
});
export type OrderLine = z.infer<typeof OrderLine>;

/** Status page (`GET /orders/{number}?t=`) and account order detail. Never contains other customers' data. */
export const OrderView = z.object({
  number: OrderNumber,
  status: OrderStatus,
  location: z.object({ id: LocationId, name: z.string(), address: z.string() }),
  /** The slot the customer asked for. */
  requestedSlot: OrderTime,
  /** The pickup time the owner confirmed; null until confirmed. */
  pickup: OrderTime.nullable(),
  items: z.array(OrderLine).min(1),
  /** Estimate of priced lines; the final total is set when weighed at pickup. */
  estTotalCents: Cents,
  /** true = at least one line is priced at pickup. */
  hasAskForPrice: z.boolean(),
  customerNote: z.string().nullable(),
  /** Why the order was declined or cancelled, when the owner gave a reason. */
  statusReason: z.string().nullable(),
  paymentStatus: PaymentStatus,
  /** Whether the customer may cancel now, per the `customer_cancel` setting at this moment. */
  canCancel: z.boolean(),
  createdAt: z.iso.datetime(),
  confirmedAt: z.iso.datetime().nullable(),
});
export type OrderView = z.infer<typeof OrderView>;

/** Answer to a successful checkout; the web app redirects to `/orders/{number}?t={statusToken}`. */
export const CreateOrderResponse = z.object({
  order: OrderView,
  /**
   * Secret for the status-page link (Decision 4): derived from a server secret and the order id, never
   * stored, so an idempotent retry of the same checkout returns the same working link.
   */
  statusToken: z.string().min(32).max(128),
});
export type CreateOrderResponse = z.infer<typeof CreateOrderResponse>;

export const OrderNumberParams = z.object({ number: OrderNumber });
export type OrderNumberParams = z.infer<typeof OrderNumberParams>;

/** `?t=` on the status page. */
export const OrderStatusQuery = z.object({ t: z.string().min(32).max(128) });
export type OrderStatusQuery = z.infer<typeof OrderStatusQuery>;

export const OrderResponse = z.object({ order: OrderView });
export type OrderResponse = z.infer<typeof OrderResponse>;

/** Customer cancel (`POST /me/orders/{number}/cancel`); allowed only as `customer_cancel` says. */
export const CancelOrderRequest = z.object({ reason: z.string().trim().max(200).optional() });
export type CancelOrderRequest = z.infer<typeof CancelOrderRequest>;
