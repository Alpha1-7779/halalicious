// Owner settings (spec "Settings"): one row per key in `settings`, edited in Admin > Settings. Golden
// rule 12: every owner decision is a setting with a default, never hard-coded. Defaults are seeded from
// packages/core/seed/settings.json; these schemas say what a valid value is.

import { z } from "zod";
import { Announcement, SeasonalSale } from "./site";

export const CustomerCancel = z.enum(["call_only", "pending_only", "until_cutoff"]);
export type CustomerCancel = z.infer<typeof CustomerCancel>;

export const StockScope = z.enum(["global", "location"]);
export type StockScope = z.infer<typeof StockScope>;

export const Weekday = z.enum(["sun", "mon", "tue", "wed", "thu", "fri", "sat"]);
export type Weekday = z.infer<typeof Weekday>;

/** One schema per settings key. */
export const SettingSchemas = {
  /** Who can cancel online: nobody (call or text), pending orders only, or until the cut-off. */
  customer_cancel: CustomerCancel,
  /** Scope pre-filled for new weekly stock rows; each row can differ. */
  stock_default_scope: StockScope,
  /** First day of the weekly stock grid, Arizona time. */
  stock_week_start: Weekday,
  /** What happens to unsold stock when a new week starts. */
  stock_week_end: z.enum(["carry_over", "reset"]),
  /** A product with no stock row this week is sold as normal or shown as unavailable. */
  untracked_products: z.enum(["available", "unavailable"]),
  /** Show "Available on request" when another location has the item. */
  cross_location_requests: z.boolean(),
  /** Share of a per-lb stock row that can be sold, 50-100 %. */
  sell_through_pct: z.number().int().min(50).max(100),
  /** Low-stock Telegram alert thresholds. */
  low_stock_lb: z.number().min(0).max(1000),
  low_stock_count: z.number().int().min(0).max(1000),
  /** Minutes a pending order waits before the owner is reminded. */
  confirm_reminder_minutes: z.number().int().min(5).max(24 * 60),
  /** Estimated totals for per-lb items in emails. */
  show_estimates: z.boolean(),
  orders_per_phone_per_day: z.number().int().min(1).max(20),
  /** Owner alert emails; empty = the `OWNER_EMAILS` environment variable. */
  notify_emails: z.array(z.string().trim().toLowerCase().pipe(z.email())).max(10),
  telegram_enabled: z.boolean(),
  /** Name shown next to Zelle at checkout; empty = "Zelle: set in admin". */
  zelle_name: z.string().trim().max(80),
  /**
   * Online payment module. Pay at pickup only (Rule 26): stays off until a provider is chosen, which needs
   * a code change and a decision, not just a settings switch.
   */
  online_payments: z.literal(false),
  seasonal_sale: SeasonalSale,
  announcement: Announcement,
} as const;

export type SettingKey = keyof typeof SettingSchemas;
export const SETTING_KEYS = Object.keys(SettingSchemas) as SettingKey[];
export const SettingKey = z.enum(SETTING_KEYS as [SettingKey, ...SettingKey[]]);

/** Every owner setting, as the services read them. */
export const OwnerSettings = z.object(SettingSchemas);
export type OwnerSettings = z.infer<typeof OwnerSettings>;

/** `GET /admin/settings`. */
export const SettingsResponse = z.object({ settings: OwnerSettings });
export type SettingsResponse = z.infer<typeof SettingsResponse>;

/** `PATCH /admin/settings`: one or more keys; each change writes `settings_history` (forward only). */
export const UpdateSettingsRequest = OwnerSettings.partial()
  .strict()
  .refine((s) => Object.keys(s).length > 0, { message: "nothing to update" });
export type UpdateSettingsRequest = z.infer<typeof UpdateSettingsRequest>;

/** Validates one stored value; returns null when the row is missing or invalid, so callers use the default. */
export function parseSetting<K extends SettingKey>(key: K, value: unknown): z.infer<(typeof SettingSchemas)[K]> | null {
  const result = SettingSchemas[key].safeParse(value);
  return result.success ? (result.data as z.infer<(typeof SettingSchemas)[K]>) : null;
}
