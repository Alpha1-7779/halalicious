import { ORDER_STATUSES, type OrderStatus } from "@halalicious/contracts";
import { describe, expect, it } from "vitest";
import { orderTime, ownerEmails } from "./order-messages";
import { ALLOWED_TRANSITIONS, canTransition, customerCanCancel } from "./orders";

describe("status transitions (Rule 1)", () => {
  const allowed: [OrderStatus, OrderStatus][] = [
    ["pending", "confirmed"],
    ["pending", "declined"],
    ["pending", "expired"],
    ["pending", "cancelled"],
    ["confirmed", "ready"],
    ["confirmed", "cancelled"],
    ["ready", "picked_up"],
    ["ready", "cancelled"],
  ];

  it("allows exactly the spec's transitions and nothing else (owner may cancel a ready order)", () => {
    for (const from of ORDER_STATUSES) {
      for (const to of ORDER_STATUSES) {
        const expected = allowed.some(([f, t]) => f === from && t === to);
        expect(canTransition(from, to), `${from} -> ${to}`).toBe(expected);
      }
    }
  });

  it("has no way out of a closed status", () => {
    for (const closed of ["picked_up", "declined", "expired", "cancelled"] as const) expect(ALLOWED_TRANSITIONS[closed]).toEqual([]);
  });
});

describe("customerCanCancel (customer_cancel, Rule 8)", () => {
  const slot = new Date("2026-12-12T17:30:00Z"); // Sat 10:30 Arizona
  const lead = 60; // cut-off 9:30 Arizona = 16:30Z
  const before = new Date("2026-12-12T16:29:00Z");
  const after = new Date("2026-12-12T16:30:00Z");
  const order = (status: OrderStatus) => ({ status, requestedSlotAt: slot, pickupAt: status === "pending" ? null : slot });

  it("call_only never allows an online cancel", () => {
    expect(customerCanCancel(order("pending"), "call_only", lead, before)).toBe(false);
  });

  it("pending_only allows pending orders only", () => {
    expect(customerCanCancel(order("pending"), "pending_only", lead, after)).toBe(true);
    expect(customerCanCancel(order("confirmed"), "pending_only", lead, before)).toBe(false);
  });

  it("until_cutoff allows pending, and confirmed before the cut-off", () => {
    expect(customerCanCancel(order("pending"), "until_cutoff", lead, after)).toBe(true);
    expect(customerCanCancel(order("confirmed"), "until_cutoff", lead, before)).toBe(true);
    expect(customerCanCancel(order("confirmed"), "until_cutoff", lead, after)).toBe(false);
    expect(customerCanCancel(order("ready"), "until_cutoff", lead, before)).toBe(false);
  });

  it("uses the confirmed pickup time when the owner moved it", () => {
    const moved = { status: "confirmed" as const, requestedSlotAt: slot, pickupAt: new Date("2026-12-12T20:00:00Z") };
    expect(customerCanCancel(moved, "until_cutoff", lead, new Date("2026-12-12T18:00:00Z"))).toBe(true);
  });
});

describe("message helpers", () => {
  it("labels times in Arizona with the day name", () => {
    expect(orderTime(new Date("2026-12-12T17:30:00Z"))).toEqual({ startsAt: "2026-12-12T17:30:00.000Z", label: "Sat, Dec 12, 10:30 AM" });
  });

  it("takes owner addresses from the setting, else from OWNER_EMAILS, cleaned and without duplicates", () => {
    expect(ownerEmails(["a@example.com"], "env@example.com")).toEqual(["a@example.com"]);
    expect(ownerEmails([], " Env@Example.com, env@example.com ,,not-an-email")).toEqual(["env@example.com"]);
    expect(ownerEmails([], undefined)).toEqual([]);
  });
});
