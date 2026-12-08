// Owner settings (spec "Settings", golden rule 12). Every value is validated with its contract when read; a
// missing or invalid row falls back to the default below, so a bad edit can never break ordering.
// The defaults equal seed/settings.json + seed/preorder.json (a test keeps them in step).

import { OwnerSettings, parseSetting, SETTING_KEYS, type SettingKey } from "@halalicious/contracts";
import { getDb, type DbOrTx } from "../db/client";
import { settings } from "../db/schema";
import { logger } from "../logger";

export const DEFAULT_OWNER_SETTINGS: OwnerSettings = OwnerSettings.parse({
  customer_cancel: "call_only",
  stock_default_scope: "global",
  stock_week_start: "mon",
  stock_week_end: "carry_over",
  untracked_products: "available",
  cross_location_requests: true,
  sell_through_pct: 90,
  low_stock_lb: 8,
  low_stock_count: 3,
  confirm_reminder_minutes: 60,
  show_estimates: true,
  orders_per_phone_per_day: 5,
  notify_emails: [],
  telegram_enabled: true,
  zelle_name: "",
  online_payments: false,
  seasonal_sale: {
    on: true,
    navLabel: "Qurbani",
    name: "Qurbani pre-orders are open",
    description:
      "Reserve your goat, lamb or cow share for Eid al-Adha. We prepare it Zabiha and have it ready for pickup on your chosen day. The final price is set when we weigh it at pickup.",
    items: [
      { label: "Whole goat (Qurbani)", minLb: null, maxLb: null, pricePerLbCents: null },
      { label: "Whole lamb (Qurbani)", minLb: null, maxLb: null, pricePerLbCents: null },
      { label: "Cow share, 1/7 (Qurbani)", minLb: null, maxLb: null, pricePerLbCents: null },
    ],
  },
  announcement: "",
});

/** Merges stored rows over the defaults; invalid rows are ignored and logged by key only (never the value). */
export function resolveSettings(rows: readonly { key: string; value: unknown }[]): OwnerSettings {
  const resolved: Record<string, unknown> = { ...DEFAULT_OWNER_SETTINGS };
  for (const { key, value } of rows) {
    if (!(SETTING_KEYS as readonly string[]).includes(key)) continue;
    const parsed = parseSetting(key as SettingKey, value);
    if (parsed === null) logger.warn({ setting: key }, "invalid setting ignored, default used");
    else resolved[key] = parsed;
  }
  return resolved as OwnerSettings;
}

/** Every owner setting as the services use it right now (Guardrail 1: read at the moment of use). */
export async function getOwnerSettings({ db = getDb() }: { db?: DbOrTx } = {}): Promise<OwnerSettings> {
  const rows = await db.select({ key: settings.key, value: settings.value }).from(settings);
  return resolveSettings(rows);
}
