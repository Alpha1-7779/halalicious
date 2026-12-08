import { describe, expect, it } from "vitest";
import { loadSeedData } from "../seed/data";
import { DEFAULT_OWNER_SETTINGS, resolveSettings } from "./settings";

describe("DEFAULT_OWNER_SETTINGS", () => {
  it("equals the seeded defaults, so a fresh database and the code agree", () => {
    const seed = loadSeedData();
    const seeded = { ...seed.settings, seasonal_sale: seed.site?.seasonalSale, announcement: seed.site?.announcement };
    expect(DEFAULT_OWNER_SETTINGS).toEqual(seeded);
  });
});

describe("resolveSettings", () => {
  it("uses stored values over defaults and ignores unknown keys", () => {
    const s = resolveSettings([
      { key: "customer_cancel", value: "pending_only" },
      { key: "sell_through_pct", value: 80 },
      { key: "old_setting", value: 1 },
    ]);
    expect(s.customer_cancel).toBe("pending_only");
    expect(s.sell_through_pct).toBe(80);
    expect(s).not.toHaveProperty("old_setting");
  });

  it("falls back to the default for an invalid stored value", () => {
    const s = resolveSettings([
      { key: "customer_cancel", value: "always" },
      { key: "orders_per_phone_per_day", value: 0 },
      { key: "online_payments", value: true },
    ]);
    expect(s.customer_cancel).toBe("call_only");
    expect(s.orders_per_phone_per_day).toBe(5);
    expect(s.online_payments).toBe(false);
  });
});
