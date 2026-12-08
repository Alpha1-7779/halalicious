import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { OwnerSettings, SETTING_KEYS, UpdateSettingsRequest, parseSetting } from "./index";

// The seeded defaults live in core; they must always be valid settings.
function seedJson(name: string): unknown {
  return JSON.parse(readFileSync(fileURLToPath(new URL(`../../core/seed/${name}`, import.meta.url)), "utf8"));
}

function seededSettings(): Record<string, unknown> {
  const defaults = seedJson("settings.json") as { settings: Record<string, unknown> };
  const preorder = seedJson("preorder.json") as { seasonalSale: unknown; announcement: unknown };
  return { ...defaults.settings, seasonal_sale: preorder.seasonalSale, announcement: preorder.announcement };
}

describe("OwnerSettings", () => {
  it("accepts every seeded default, and the seed sets every key", () => {
    const seeded = seededSettings();
    expect(OwnerSettings.safeParse(seeded).success).toBe(true);
    expect(Object.keys(seeded).sort()).toEqual([...SETTING_KEYS].sort());
  });

  it("starts with call-only cancel, global stock, Monday weeks and 90 % sell-through", () => {
    const s = OwnerSettings.parse(seededSettings());
    expect(s.customer_cancel).toBe("call_only");
    expect(s.stock_default_scope).toBe("global");
    expect(s.stock_week_start).toBe("mon");
    expect(s.sell_through_pct).toBe(90);
  });
});

describe("parseSetting", () => {
  it("returns a valid value and null for a bad or missing one (callers then use the default)", () => {
    expect(parseSetting("customer_cancel", "pending_only")).toBe("pending_only");
    expect(parseSetting("customer_cancel", "always")).toBeNull();
    expect(parseSetting("sell_through_pct", 40)).toBeNull();
    expect(parseSetting("orders_per_phone_per_day", 21)).toBeNull();
    expect(parseSetting("zelle_name", undefined)).toBeNull();
  });

  it("lower-cases owner alert emails", () => {
    expect(parseSetting("notify_emails", [" Owner@Example.com "])).toEqual(["owner@example.com"]);
    expect(parseSetting("notify_emails", ["not-an-email"])).toBeNull();
  });
});

describe("UpdateSettingsRequest", () => {
  it("accepts a partial update and rejects empty or unknown keys", () => {
    expect(UpdateSettingsRequest.safeParse({ customer_cancel: "until_cutoff" }).success).toBe(true);
    expect(UpdateSettingsRequest.safeParse({}).success).toBe(false);
    expect(UpdateSettingsRequest.safeParse({ stock_mode: "global" }).success).toBe(false);
  });

  it("cannot switch online payments on (pay at pickup only, Rule 26)", () => {
    expect(UpdateSettingsRequest.safeParse({ online_payments: true }).success).toBe(false);
    expect(UpdateSettingsRequest.safeParse({ online_payments: false }).success).toBe(true);
    expect(parseSetting("online_payments", true)).toBeNull();
  });
});
