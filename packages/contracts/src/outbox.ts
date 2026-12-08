// Outbox messages (spec "Messages", `notifications-outbox`, Decision 4).
//
// Two shapes per message template:
// - `OutboxPayload`: what a service writes to `outbox.payload` in the same transaction as the change.
//   A self-contained snapshot (so a message says what was true at that moment) plus the order id.
//   It never contains a secret: no token, no token link.
// - `RenderInput`: the payload plus `links`, built by the worker at send time and passed to the pure
//   email and Telegram templates. It exists only in memory while sending; never store or log it.
//
// Links (Decision 4): owner Confirm/Decline links get a fresh action token when the worker sends the
// message (only its SHA-256 hash is stored; 48 h, single use, POST only). The customer status link is
// derived from a server secret and the order id, so it is never stored and an idempotent checkout retry
// returns the same working link.
//
// Channels: the owner's Telegram payloads have no customer email field at all, and a flagged order (a line
// needs a stock decision) can only render a Review link in Telegram, never a one-tap Confirm.

import { z } from "zod";
import { Cents } from "./money";
import { Unit } from "./catalog";
import { ItemAvailability, OrderNumber, OrderStatus, OrderTime } from "./orders";

export const OUTBOX_CHANNELS = ["email", "telegram"] as const;
export const OutboxChannel = z.enum(OUTBOX_CHANNELS);
export type OutboxChannel = z.infer<typeof OutboxChannel>;

/** Values of `outbox.event_type`. */
export const OUTBOX_EVENT_TYPES = [
  "order.created",
  "order.confirmed",
  "order.changed",
  "order.declined",
  "order.cancelled",
  "order.expired",
  "order.unconfirmed",
  "stock.low",
  "outbox.failed",
] as const;
export const OutboxEventType = z.enum(OUTBOX_EVENT_TYPES);
export type OutboxEventType = z.infer<typeof OutboxEventType>;

/** Retry delays after each failed send, in minutes; after the last one the row is `failed`. */
export const OUTBOX_RETRY_MINUTES = [1, 5, 15, 60] as const;

// ---------- shared snapshots ----------

const MessageLine = z.object({
  name: z.string(),
  unit: Unit,
  qty: z.number().positive(),
  options: z.record(z.string(), z.string()),
  unitPriceCents: Cents.nullable(),
  lineEstCents: Cents.nullable(),
  availability: ItemAvailability,
});

/** The order as it is at the moment the message is written. */
export const OrderSnapshot = z.object({
  number: OrderNumber,
  status: OrderStatus,
  location: z.object({ name: z.string(), address: z.string(), mapUrl: z.string().nullable() }),
  requestedSlot: OrderTime,
  pickup: OrderTime.nullable(),
  items: z.array(MessageLine).min(1),
  estTotalCents: Cents,
  hasAskForPrice: z.boolean(),
  customerNote: z.string().nullable(),
});
export type OrderSnapshot = z.infer<typeof OrderSnapshot>;

const orderRef = { orderId: z.uuid(), order: OrderSnapshot };
const forCustomer = { ...orderRef, customerName: z.string() };
const ownerEmailCustomer = z.object({ name: z.string(), phone: z.string(), email: z.string().nullable() });
/** Telegram never shows the customer's email: the field does not exist here, so parsing drops it. */
const ownerTelegramCustomer = z.object({ name: z.string(), phone: z.string() });
const cancelledBy = { by: z.enum(["customer", "owner"]), reason: z.string().nullable() };

// ---------- persisted payloads (no secrets) ----------

const payloads = {
  "order.created.customer": z.object(forCustomer),
  "order.created.owner_email": z.object({ ...orderRef, customer: ownerEmailCustomer, flagged: z.boolean() }),
  "order.created.owner_telegram": z.object({ ...orderRef, customer: ownerTelegramCustomer, flagged: z.boolean() }),
  "order.confirmed": z.object({
    ...forCustomer,
    order: OrderSnapshot.extend({ pickup: OrderTime }),
    /** Owner setting `show_estimates`. */
    showEstimate: z.boolean(),
    /** Pay-at-pickup line; empty = not set. */
    zelleName: z.string(),
  }),
  "order.changed": z.object({
    ...forCustomer,
    /** Plain sentences, e.g. "Pickup moved to Sat, Dec 12, 11:00 AM". */
    changes: z.array(z.string()).min(1),
    showEstimate: z.boolean(),
  }),
  "order.declined": z.object({ ...forCustomer, reason: z.string().nullable() }),
  "order.cancelled.customer": z.object({ ...forCustomer, ...cancelledBy }),
  "order.cancelled.owner_email": z.object({ ...orderRef, customer: ownerEmailCustomer, ...cancelledBy }),
  "order.cancelled.owner_telegram": z.object({ ...orderRef, customer: ownerTelegramCustomer, ...cancelledBy }),
  "order.expired": z.object(forCustomer),
  "order.unconfirmed": z.object({
    orderId: z.uuid(),
    number: OrderNumber,
    locationName: z.string(),
    requestedSlot: OrderTime,
    minutesWaiting: z.number().int().nonnegative(),
  }),
  "stock.low": z.object({
    productName: z.string(),
    unit: Unit,
    /** What is left to sell, in `unit`. */
    remaining: z.number(),
    /** null = the global pool. */
    locationName: z.string().nullable(),
    weekStart: z.iso.date(),
  }),
  "outbox.failed": z.object({
    /** Identifies the failed row only; never its content or recipient. */
    outboxId: z.uuid(),
    eventType: OutboxEventType,
    channel: OutboxChannel,
    attempts: z.number().int().positive(),
  }),
} as const;

export type OutboxTemplate = keyof typeof payloads;
export const OUTBOX_TEMPLATES = Object.keys(payloads) as OutboxTemplate[];

/** The channel each template is sent on. */
export const TEMPLATE_CHANNEL: Record<OutboxTemplate, OutboxChannel> = {
  "order.created.customer": "email",
  "order.created.owner_email": "email",
  "order.created.owner_telegram": "telegram",
  "order.confirmed": "email",
  "order.changed": "email",
  "order.declined": "email",
  "order.cancelled.customer": "email",
  "order.cancelled.owner_email": "email",
  "order.cancelled.owner_telegram": "telegram",
  "order.expired": "email",
  "order.unconfirmed": "telegram",
  "stock.low": "telegram",
  "outbox.failed": "telegram",
};

function withTemplate<T extends OutboxTemplate>(template: T) {
  return payloads[template].extend({ template: z.literal(template) });
}

/** What services write to `outbox.payload`. Contains no token and no token link. */
export const OutboxPayload = z.discriminatedUnion("template", [
  withTemplate("order.created.customer"),
  withTemplate("order.created.owner_email"),
  withTemplate("order.created.owner_telegram"),
  withTemplate("order.confirmed"),
  withTemplate("order.changed"),
  withTemplate("order.declined"),
  withTemplate("order.cancelled.customer"),
  withTemplate("order.cancelled.owner_email"),
  withTemplate("order.cancelled.owner_telegram"),
  withTemplate("order.expired"),
  withTemplate("order.unconfirmed"),
  withTemplate("stock.low"),
  withTemplate("outbox.failed"),
]);
export type OutboxPayload = z.infer<typeof OutboxPayload>;

// ---------- render input (payload + links built at send time; memory only) ----------

const statusLink = z.object({ statusUrl: z.url() });
/** Owner email always offers Confirm/Decline: the confirm page itself shows any stock choices. */
const confirmDeclineLinks = z.object({ confirmUrl: z.url(), declineUrl: z.url() });
/** Admin order page; sign-in required, no token. */
const reviewLink = z.object({ reviewUrl: z.url() });

/** Telegram for a new order: one-tap Confirm/Decline, or Review only when the order is flagged. */
const telegramCreatedLinks = z.discriminatedUnion("kind", [
  confirmDeclineLinks.extend({ kind: z.literal("confirm_decline") }),
  reviewLink.extend({ kind: z.literal("review") }),
]);

export const RenderInput = z.discriminatedUnion("template", [
  withTemplate("order.created.customer").extend({ links: statusLink }),
  withTemplate("order.created.owner_email").extend({ links: confirmDeclineLinks }),
  payloads["order.created.owner_telegram"]
    .extend({ template: z.literal("order.created.owner_telegram"), links: telegramCreatedLinks })
    .refine((m) => !m.flagged || m.links.kind === "review", {
      message: "a flagged order gets no one-tap Confirm in Telegram",
      path: ["links"],
    }),
  withTemplate("order.confirmed").extend({ links: statusLink }),
  withTemplate("order.changed").extend({ links: statusLink }),
  withTemplate("order.declined").extend({ links: statusLink }),
  withTemplate("order.cancelled.customer").extend({ links: statusLink }),
  withTemplate("order.cancelled.owner_email").extend({ links: reviewLink }),
  withTemplate("order.cancelled.owner_telegram").extend({ links: reviewLink }),
  withTemplate("order.expired").extend({ links: statusLink }),
  withTemplate("order.unconfirmed").extend({ links: reviewLink }),
  withTemplate("stock.low").extend({ links: z.object({}) }),
  withTemplate("outbox.failed").extend({ links: z.object({}) }),
]);
export type RenderInput = z.infer<typeof RenderInput>;

/** "order.created.owner_telegram" -> "order.created" (the `outbox.event_type` column). */
export function outboxEventType(template: OutboxTemplate): OutboxEventType {
  return OutboxEventType.parse(template.replace(/\.(customer|owner_email|owner_telegram)$/, ""));
}
