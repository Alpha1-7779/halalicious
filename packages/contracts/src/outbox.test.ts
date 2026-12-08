import { describe, expect, it } from "vitest";
import {
  OUTBOX_EVENT_TYPES,
  OUTBOX_RETRY_MINUTES,
  OUTBOX_TEMPLATES,
  OutboxPayload,
  RenderInput,
  TEMPLATE_CHANNEL,
  outboxEventType,
} from "./index";

const orderId = "0b6c3a52-7f0e-4d3c-9a43-2f6f9d1e5a10";
const order = {
  number: "26-0001",
  status: "pending",
  location: { name: "Chandler Truck", address: "1 Example St, Chandler, AZ 85249", mapUrl: null },
  requestedSlot: { startsAt: "2026-12-12T17:30:00.000Z", label: "Sat, Dec 12, 10:30 AM" },
  pickup: null,
  items: [{ name: "Goat (bone-in)", unit: "lb", qty: 1.5, options: { cut: "Curry cut" }, unitPriceCents: 1299, lineEstCents: 1949, availability: "ok" }],
  estTotalCents: 1949,
  hasAskForPrice: false,
  customerNote: null,
};
const customer = { name: "Jane Example", phone: "+14805550101", email: "jane@example.com" };
const site = "https://hal.tst.wedigitiz.com";
const confirmDecline = { confirmUrl: `${site}/admin/orders/x/confirm?t=test`, declineUrl: `${site}/admin/orders/x/decline?t=test` };

/** Every string anywhere in a value. */
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === "object") return Object.values(value).flatMap(strings);
  return [];
}

describe("OutboxPayload (what is stored)", () => {
  it("stores no link: URL fields sent by a caller are dropped", () => {
    const parsed = OutboxPayload.parse({
      template: "order.created.customer", orderId, order, customerName: "Jane Example",
      statusUrl: `${site}/orders/26-0001?t=secret`, links: { statusUrl: `${site}/orders/26-0001?t=secret` },
    });
    expect(strings(parsed).some((s) => s.includes("?t="))).toBe(false);
    expect(parsed).not.toHaveProperty("links");
  });

  it("keeps the customer email for the owner's email and drops it for Telegram", () => {
    const email = OutboxPayload.parse({ template: "order.created.owner_email", orderId, order, customer, flagged: false });
    expect(strings(email)).toContain("jane@example.com");
    for (const template of ["order.created.owner_telegram", "order.cancelled.owner_telegram"] as const) {
      const extra = template === "order.cancelled.owner_telegram" ? { by: "customer", reason: null } : { flagged: false };
      const telegram = OutboxPayload.parse({ template, orderId, order, customer, ...extra });
      expect(strings(telegram)).not.toContain("jane@example.com");
    }
  });

  it("requires a confirmed pickup time on the confirmation email", () => {
    const confirmed = { template: "order.confirmed", orderId, order, customerName: "Jane Example", showEstimate: true, zelleName: "" };
    expect(OutboxPayload.safeParse(confirmed).success).toBe(false);
    const pickup = { startsAt: "2026-12-12T18:00:00.000Z", label: "Sat, Dec 12, 11:00 AM" };
    expect(OutboxPayload.safeParse({ ...confirmed, order: { ...order, status: "confirmed", pickup } }).success).toBe(true);
  });

  it("carries no message content or recipient in a developer failure alert", () => {
    const failed = { template: "outbox.failed", outboxId: orderId, eventType: "order.created", channel: "email", attempts: 5 };
    expect(OutboxPayload.parse({ ...failed, order, recipient: "jane@example.com" })).toEqual(failed);
  });

  it("rejects an unknown template", () => {
    expect(OutboxPayload.safeParse({ template: "order.shipped", orderId, order, customerName: "x" }).success).toBe(false);
  });
});

describe("RenderInput (built at send time, memory only)", () => {
  const telegramBase = { template: "order.created.owner_telegram", orderId, order, customer: { name: customer.name, phone: customer.phone } };

  it("gives the owner's email Confirm and Decline links", () => {
    const input = { template: "order.created.owner_email", orderId, order, customer, flagged: true, links: confirmDecline };
    expect(RenderInput.safeParse(input).success).toBe(true);
    expect(RenderInput.safeParse({ ...input, links: {} }).success).toBe(false);
  });

  it("allows one-tap Confirm in Telegram only when the order is not flagged", () => {
    const confirm = { kind: "confirm_decline", ...confirmDecline };
    const review = { kind: "review", reviewUrl: `${site}/admin/orders/x` };
    expect(RenderInput.safeParse({ ...telegramBase, flagged: false, links: confirm }).success).toBe(true);
    expect(RenderInput.safeParse({ ...telegramBase, flagged: true, links: confirm }).success).toBe(false);
    expect(RenderInput.safeParse({ ...telegramBase, flagged: true, links: review }).success).toBe(true);
  });

  it("needs the status link for customer messages", () => {
    const base = { template: "order.expired", orderId, order, customerName: "Jane Example" };
    expect(RenderInput.safeParse({ ...base, links: { statusUrl: `${site}/orders/26-0001?t=test` } }).success).toBe(true);
    expect(RenderInput.safeParse({ ...base, links: {} }).success).toBe(false);
  });
});

describe("templates", () => {
  it("map to known event types and channels; owner Telegram templates go to Telegram", () => {
    expect(OUTBOX_TEMPLATES.map(outboxEventType).every((t) => (OUTBOX_EVENT_TYPES as readonly string[]).includes(t))).toBe(true);
    expect(new Set(OUTBOX_TEMPLATES.map(outboxEventType))).toEqual(new Set(OUTBOX_EVENT_TYPES));
    expect(outboxEventType("order.created.owner_telegram")).toBe("order.created");
    expect(TEMPLATE_CHANNEL["order.created.owner_telegram"]).toBe("telegram");
    expect(TEMPLATE_CHANNEL["order.created.owner_email"]).toBe("email");
  });

  it("have one render input per stored payload", () => {
    expect(OutboxPayload.options).toHaveLength(OUTBOX_TEMPLATES.length);
    expect(RenderInput.options).toHaveLength(OUTBOX_TEMPLATES.length);
  });
});

it("retries after 1, 5, 15 and 60 minutes", () => {
  expect(OUTBOX_RETRY_MINUTES).toEqual([1, 5, 15, 60]);
});
