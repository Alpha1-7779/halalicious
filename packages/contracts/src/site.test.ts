import { describe, expect, it } from "vitest";
import { LocationSummary, PickupDay, SeasonalSale, SiteResponse } from "./index";

const sale = {
  on: true,
  navLabel: "Qurbani",
  name: "Qurbani pre-orders are open",
  description: "Reserve for Eid.",
  items: [{ label: "Whole goat (Qurbani)", minLb: 35, maxLb: 45, pricePerLbCents: null }],
};

describe("SeasonalSale", () => {
  it("accepts owner-defined items with an expected weight range", () => {
    expect(SeasonalSale.safeParse(sale).success).toBe(true);
  });

  it("accepts weights still to be confirmed", () => {
    const item = { label: "Cow share, 1/7", minLb: null, maxLb: null, pricePerLbCents: null };
    expect(SeasonalSale.safeParse({ ...sale, items: [item] }).success).toBe(true);
  });

  it("rejects a minimum weight above the maximum, an empty name and no items", () => {
    expect(SeasonalSale.safeParse({ ...sale, items: [{ ...sale.items[0], minLb: 50, maxLb: 30 }] }).success).toBe(false);
    expect(SeasonalSale.safeParse({ ...sale, name: "  " }).success).toBe(false);
    expect(SeasonalSale.safeParse({ ...sale, items: [] }).success).toBe(false);
  });
});

describe("SiteResponse", () => {
  it("has no `on` flag: a sale that is off is null", () => {
    const { on: _on, ...shown } = sale;
    const contact = { phoneTel: null, phoneDisplay: null, whatsappUrl: null };
    expect(SiteResponse.safeParse({ seasonalSale: shown, announcement: null, contact }).success).toBe(true);
    expect(SiteResponse.safeParse({ seasonalSale: null, announcement: null, contact }).success).toBe(true);
  });

  it("rejects a WhatsApp link that is not a URL", () => {
    const contact = { phoneTel: null, phoneDisplay: null, whatsappUrl: "4805550100" };
    expect(SiteResponse.safeParse({ seasonalSale: null, announcement: null, contact }).success).toBe(false);
  });
});

describe("PickupDay and nextPickup", () => {
  it("accepts a not-available day with no windows", () => {
    expect(PickupDay.safeParse({ date: "2026-12-06", label: "Sun, Dec 6", available: false, windows: [] }).success).toBe(true);
  });

  it("requires nextPickup on a location summary (null = nothing published)", () => {
    const summary = {
      id: "chandler", kind: "truck", name: "Chandler Truck", address: "1 Example St", city: "Chandler",
      state: "AZ", zip: "85249", mapUrl: null, whatsappUrl: null, confirmed: true,
      todayHours: null, nextOpenDay: null,
    };
    expect(LocationSummary.safeParse(summary).success).toBe(false);
    expect(LocationSummary.parse({ ...summary, nextPickup: null }).hasSpecials).toBe(false);
  });
});
