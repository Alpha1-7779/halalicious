// Outbox rows for order events (spec "Messages", Rule 24, Decision 4). Pure builders plus one insert helper the
// orders service calls inside its transaction. Payloads are snapshots validated by contracts `OutboxPayload`:
// they never hold a token or a link (the worker adds links at send time), and Telegram payloads have no email.

import {
  BUSINESS_TIMEZONE,
  OutboxPayload,
  outboxEventType,
  TEMPLATE_CHANNEL,
  type OrderSnapshot,
  type OrderTime,
  type OwnerSettings,
} from "@halalicious/contracts";
import type { DbOrTx } from "../db/client";
import { orderItems, orders, outbox } from "../db/schema";

type OrderRow = typeof orders.$inferSelect;
type ItemRow = typeof orderItems.$inferSelect;

const timeLabel = new Intl.DateTimeFormat("en-US", {
  timeZone: BUSINESS_TIMEZONE,
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** A UTC instant with its Arizona label, e.g. "Sat, Dec 12, 10:30 AM". */
export function orderTime(at: Date): OrderTime {
  return { startsAt: at.toISOString(), label: timeLabel.format(at) };
}

/** What every message needs about the order besides its own row. */
export interface MessageContext {
  order: OrderRow;
  items: readonly ItemRow[];
  mapUrl: string | null;
  /** The customer's phone (E.164); null only for walk-ins. */
  customerPhone: string | null;
  settings: Pick<OwnerSettings, "notify_emails" | "telegram_enabled" | "show_estimates" | "zelle_name">;
  /** `OWNER_EMAILS` env value, used when the `notify_emails` setting is empty. */
  ownerEmailsEnv: string | undefined;
}

export interface OutboxMessage {
  recipient: string;
  payload: OutboxPayload;
}

/** The order as it is now, for a message. Unavailable lines stay listed but carry no estimate. */
export function orderSnapshot(order: OrderRow, items: readonly ItemRow[], mapUrl: string | null): OrderSnapshot {
  return {
    number: order.number,
    status: order.status,
    location: { name: order.locationName, address: order.locationAddress, mapUrl },
    requestedSlot: orderTime(order.requestedSlotAt ?? order.createdAt),
    pickup: order.pickupAt ? orderTime(order.pickupAt) : null,
    items: [...items]
      .sort((a, b) => a.sort - b.sort)
      .map((i) => ({
        name: i.nameSnapshot,
        unit: i.unit,
        qty: Number(i.qty),
        options: i.options,
        unitPriceCents: i.unitPriceCents,
        lineEstCents: i.availability === "unavailable" ? null : i.lineEstCents,
        availability: i.availability,
      })),
    estTotalCents: order.estTotalCents,
    hasAskForPrice: order.hasAskForPrice,
    customerNote: order.customerNote,
  };
}

/** Owner alert addresses: the `notify_emails` setting, else the comma-separated `OWNER_EMAILS` env. */
export function ownerEmails(settingEmails: readonly string[], envValue: string | undefined): string[] {
  const list = settingEmails.length ? settingEmails : (envValue ?? "").split(",");
  return [...new Set(list.map((e) => e.trim().toLowerCase()).filter((e) => /^[^\s@]+@[^\s@]+$/.test(e)))];
}

const customerName = (ctx: MessageContext) => ctx.order.customerName ?? "there";

function toCustomer(ctx: MessageContext, payload: OutboxPayload): OutboxMessage[] {
  return ctx.order.customerEmail ? [{ recipient: ctx.order.customerEmail, payload }] : [];
}

function toOwner(
  ctx: MessageContext,
  email: (customer: { name: string; phone: string; email: string | null }) => OutboxPayload,
  telegram: (customer: { name: string; phone: string }) => OutboxPayload,
): OutboxMessage[] {
  const customer = { name: ctx.order.customerName ?? "Walk-in", phone: ctx.customerPhone ?? "" };
  const messages = ownerEmails(ctx.settings.notify_emails, ctx.ownerEmailsEnv).map((recipient) => ({
    recipient,
    payload: email({ ...customer, email: ctx.order.customerEmail }),
  }));
  if (ctx.settings.telegram_enabled) messages.push({ recipient: "owner", payload: telegram(customer) });
  return messages;
}

/** order.created: customer email "received, not yet confirmed"; owner email + Telegram (spec Messages). */
export function createdMessages(ctx: MessageContext): OutboxMessage[] {
  const ref = { orderId: ctx.order.id, order: orderSnapshot(ctx.order, ctx.items, ctx.mapUrl) };
  // Cross-location "Available on request" lines (Rule 14) will set this; until then nothing is flagged.
  const flagged = false;
  return [
    ...toCustomer(ctx, { template: "order.created.customer", ...ref, customerName: customerName(ctx) }),
    ...toOwner(
      ctx,
      (customer) => ({ template: "order.created.owner_email", ...ref, customer, flagged }),
      (customer) => ({ template: "order.created.owner_telegram", ...ref, customer, flagged }),
    ),
  ];
}

export function confirmedMessages(ctx: MessageContext): OutboxMessage[] {
  const order = orderSnapshot(ctx.order, ctx.items, ctx.mapUrl);
  if (!order.pickup) throw new Error("a confirmed order has a pickup time");
  return toCustomer(ctx, {
    template: "order.confirmed",
    orderId: ctx.order.id,
    order: { ...order, pickup: order.pickup },
    customerName: customerName(ctx),
    showEstimate: ctx.settings.show_estimates,
    zelleName: ctx.settings.zelle_name,
  });
}

export function declinedMessages(ctx: MessageContext, reason: string | null): OutboxMessage[] {
  const ref = { orderId: ctx.order.id, order: orderSnapshot(ctx.order, ctx.items, ctx.mapUrl) };
  return toCustomer(ctx, { template: "order.declined", ...ref, customerName: customerName(ctx), reason });
}

export function cancelledMessages(ctx: MessageContext, by: "customer" | "owner", reason: string | null): OutboxMessage[] {
  const ref = { orderId: ctx.order.id, order: orderSnapshot(ctx.order, ctx.items, ctx.mapUrl) };
  return [
    ...toCustomer(ctx, { template: "order.cancelled.customer", ...ref, customerName: customerName(ctx), by, reason }),
    ...toOwner(
      ctx,
      (customer) => ({ template: "order.cancelled.owner_email", ...ref, customer, by, reason }),
      (customer) => ({ template: "order.cancelled.owner_telegram", ...ref, customer, by, reason }),
    ),
  ];
}

export function expiredMessages(ctx: MessageContext): OutboxMessage[] {
  const ref = { orderId: ctx.order.id, order: orderSnapshot(ctx.order, ctx.items, ctx.mapUrl) };
  return toCustomer(ctx, { template: "order.expired", ...ref, customerName: customerName(ctx) });
}

/**
 * Inserts the messages into the outbox inside the caller's transaction. Each payload is parsed by its contract
 * first, which strips unknown fields (Telegram never keeps an email) and fails loudly on a bad snapshot.
 */
export async function writeOutbox(tx: DbOrTx, orderId: string, messages: readonly OutboxMessage[], now: Date): Promise<void> {
  if (!messages.length) return;
  await tx.insert(outbox).values(
    messages.map(({ recipient, payload }) => {
      const parsed = OutboxPayload.parse(payload);
      return {
        eventType: outboxEventType(parsed.template),
        channel: TEMPLATE_CHANNEL[parsed.template],
        recipient,
        payload: parsed as Record<string, unknown>,
        orderId,
        nextAttemptAt: now,
        createdAt: now,
      };
    }),
  );
}
