import { describe, expect, it } from "vitest";
import { OUTBOX_EVENT_TYPES, OUTBOX_RETRY_MINUTES, OutboxMessage, outboxEventType, type OutboxTemplate } from "./index";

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
const customer = { customerName: "Jane Example", statusUrl: "https://hal.tst.wedigitiz.com/orders/26-0001?t=test" };
const owner = { customer: { name: "Jane Example", phone: "+14805550101", email: "jane@example.com" }, flagged: false };

describe("OutboxMessage", () => {
  it("accepts the customer and owner messages for a new order", () => {
    expect(OutboxMessage.safeParse({ template: "order.created.customer", order, ...customer }).success).toBe(true);
    const ownerMsg = {
      template: "order.created.owner", order, ...owner,
      confirmUrl: "https://hal.tst.wedigitiz.com/admin/orders/x/confirm?t=test",
      declineUrl: "https://hal.tst.wedigitiz.com/admin/orders/x/decline?t=test",
    };
    expect(OutboxMessage.safeParse(ownerMsg).success).toBe(true);
    expect(OutboxMessage.safeParse({ ...ownerMsg, confirmUrl: undefined }).success).toBe(false);
  });

  it("requires a confirmed pickup time on the confirmation email", () => {
    const confirmed = { template: "order.confirmed", order, ...customer, showEstimate: true, zelleName: "" };
    expect(OutboxMessage.safeParse(confirmed).success).toBe(false);
    const pickup = { startsAt: "2026-12-12T18:00:00.000Z", label: "Sat, Dec 12, 11:00 AM" };
    expect(OutboxMessage.safeParse({ ...confirmed, order: { ...order, status: "confirmed", pickup } }).success).toBe(true);
  });

  it("carries no message content in a developer failure alert", () => {
    const failed = { template: "outbox.failed", outboxId: "0b6c3a52-7f0e-4d3c-9a43-2f6f9d1e5a10", eventType: "order.created", channel: "email", attempts: 5 };
    const parsed = OutboxMessage.parse({ ...failed, order, recipient: "jane@example.com" });
    expect(parsed).toEqual(failed);
  });

  it("rejects an unknown template", () => {
    expect(OutboxMessage.safeParse({ template: "order.shipped", order, ...customer }).success).toBe(false);
  });
});

describe("outboxEventType", () => {
  it("maps every template to a known event type", () => {
    const templates = OutboxMessage.options.map((o) => o.shape.template.value) as OutboxTemplate[];
    expect(templates.map(outboxEventType).sort()).toEqual(
      [...OUTBOX_EVENT_TYPES, "order.created", "order.cancelled"].sort(),
    );
    expect(outboxEventType("order.created.owner")).toBe("order.created");
  });
});

it("retries after 1, 5, 15 and 60 minutes", () => {
  expect(OUTBOX_RETRY_MINUTES).toEqual([1, 5, 15, 60]);
});
