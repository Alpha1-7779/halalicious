// Outbox message payloads (spec "Messages", `notifications-outbox`). A service writes one outbox row per
// message in the same transaction as the change; the worker renders and sends it later. Payloads are
// self-contained snapshots, so the email and Telegram templates are pure functions of the payload and a
// message says what was true when the change happened.
//
// Secrets: `statusUrl`, `confirmUrl` and `declineUrl` carry one-time tokens. The database stores only
// their hashes elsewhere; the outbox row holds the link until it is sent, and the sender clears these
// fields after a successful send. Never log a payload.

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

const CustomerFields = {
  customerName: z.string(),
  /** Status page link with its token. */
  statusUrl: z.url(),
};

const OwnerOrderFields = {
  customer: z.object({
    name: z.string(),
    /** E.164. */
    phone: z.string(),
    /** Email only; Telegram messages never show the customer's email. */
    email: z.string().nullable(),
  }),
  /** Some line needs a stock decision ("Available on request"): no one-tap Confirm, only Review. */
  flagged: z.boolean(),
};

// ---------- one schema per template ----------

/** `template` names the message to render; `event_type` is the part before the audience suffix. */
export const OutboxMessage = z.discriminatedUnion("template", [
  z.object({ template: z.literal("order.created.customer"), order: OrderSnapshot, ...CustomerFields }),
  z.object({
    template: z.literal("order.created.owner"),
    order: OrderSnapshot,
    ...OwnerOrderFields,
    /** Opens the confirm page (GET shows it; only POST changes anything). */
    confirmUrl: z.url(),
    declineUrl: z.url(),
  }),
  z.object({
    template: z.literal("order.confirmed"),
    order: OrderSnapshot.extend({ pickup: OrderTime }),
    ...CustomerFields,
    /** Show the estimated total (owner setting `show_estimates`). */
    showEstimate: z.boolean(),
    /** Pay-at-pickup line, e.g. Zelle name; empty = not set. */
    zelleName: z.string(),
  }),
  z.object({
    template: z.literal("order.changed"),
    order: OrderSnapshot,
    ...CustomerFields,
    /** Plain sentences, e.g. "Pickup moved to Sat, Dec 12, 11:00 AM". */
    changes: z.array(z.string()).min(1),
    showEstimate: z.boolean(),
  }),
  z.object({ template: z.literal("order.declined"), order: OrderSnapshot, ...CustomerFields, reason: z.string().nullable() }),
  z.object({
    template: z.literal("order.cancelled.customer"),
    order: OrderSnapshot,
    ...CustomerFields,
    by: z.enum(["customer", "owner"]),
    reason: z.string().nullable(),
  }),
  z.object({
    template: z.literal("order.cancelled.owner"),
    order: OrderSnapshot,
    ...OwnerOrderFields,
    by: z.enum(["customer", "owner"]),
    reason: z.string().nullable(),
  }),
  z.object({ template: z.literal("order.expired"), order: OrderSnapshot, ...CustomerFields }),
  z.object({
    template: z.literal("order.unconfirmed"),
    number: OrderNumber,
    locationName: z.string(),
    requestedSlot: OrderTime,
    minutesWaiting: z.number().int().nonnegative(),
    /** Admin order page (sign-in required), not a token link. */
    reviewUrl: z.url(),
  }),
  z.object({
    template: z.literal("stock.low"),
    productName: z.string(),
    unit: Unit,
    /** What is left to sell, in `unit`. */
    remaining: z.number(),
    /** null = the global pool. */
    locationName: z.string().nullable(),
    weekStart: z.iso.date(),
  }),
  z.object({
    template: z.literal("outbox.failed"),
    /** Identifies the failed row only; never its content. */
    outboxId: z.uuid(),
    eventType: OutboxEventType,
    channel: OutboxChannel,
    attempts: z.number().int().positive(),
  }),
]);
export type OutboxMessage = z.infer<typeof OutboxMessage>;
export type OutboxTemplate = OutboxMessage["template"];

/** "order.created.owner" -> "order.created" (the `outbox.event_type` column). */
export function outboxEventType(template: OutboxTemplate): OutboxEventType {
  return OutboxEventType.parse(template.replace(/\.(customer|owner)$/, ""));
}

/** Fields holding one-time token links; the sender clears them once the message is sent. */
export const OUTBOX_SECRET_FIELDS = ["statusUrl", "confirmUrl", "declineUrl"] as const;
