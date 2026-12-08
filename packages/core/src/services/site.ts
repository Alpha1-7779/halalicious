// Site-wide owner settings for the storefront: seasonal sale, announcement, contact numbers.
// The sale and announcement are owner settings (edited in Admin > Settings, Step 4); the contact numbers
// come from the environment so the test site can use a test number (spec Step 2b, decision 6).

import { Announcement, contactFromEnv, SeasonalSale, type BusinessContactEnv, type SiteResponse } from "@halalicious/contracts";
import { inArray } from "drizzle-orm";
import { getDb, type DbOrTx } from "../db/client";
import { settings } from "../db/schema";
import { logger } from "../logger";

export type SiteEnv = BusinessContactEnv;

export interface SiteOptions {
  db?: DbOrTx;
  env?: SiteEnv;
}

/**
 * The storefront's banner data and contact numbers. A seasonal sale that is off, missing or invalid is
 * returned as null (nothing renders); an invalid setting is logged by key only, never by value.
 */
export async function getSiteInfo({ db = getDb(), env = process.env }: SiteOptions = {}): Promise<SiteResponse> {
  const rows = await db
    .select({ key: settings.key, value: settings.value })
    .from(settings)
    .where(inArray(settings.key, ["seasonal_sale", "announcement"]));
  const byKey = new Map(rows.map((r) => [r.key, r.value]));

  let seasonalSale: SiteResponse["seasonalSale"] = null;
  if (byKey.has("seasonal_sale")) {
    const parsed = SeasonalSale.safeParse(byKey.get("seasonal_sale"));
    if (!parsed.success) logger.warn({ setting: "seasonal_sale" }, "invalid setting ignored");
    else if (parsed.data.on) {
      const { on: _on, ...sale } = parsed.data;
      seasonalSale = sale;
    }
  }

  let announcement: string | null = null;
  if (byKey.has("announcement")) {
    const parsed = Announcement.safeParse(byKey.get("announcement"));
    if (!parsed.success) logger.warn({ setting: "announcement" }, "invalid setting ignored");
    else announcement = parsed.data || null;
  }

  return { seasonalSale, announcement, contact: contactFromEnv(env) };
}
