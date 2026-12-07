// Site-wide owner settings for the storefront: seasonal sale, announcement, contact numbers.
// The sale and announcement are owner settings (edited in Admin > Settings, Step 4); the contact numbers
// come from the environment so the test site can use a test number (spec Step 2b, decision 6).

import { Announcement, SeasonalSale, type Contact, type SiteResponse } from "@halalicious/contracts";
import { inArray } from "drizzle-orm";
import { getDb, type DbOrTx } from "../db/client";
import { settings } from "../db/schema";
import { logger } from "../logger";

export interface SiteEnv {
  /** E.164, e.g. "+14805550101": shown for calls. */
  BUSINESS_PHONE?: string;
  /** E.164: the WhatsApp chat customers message (Reserve panel). */
  BUSINESS_WHATSAPP?: string;
}

const E164 = /^\+[1-9]\d{7,14}$/;

/** "+14805550101" -> "(480) 555-0101"; other countries keep the E.164 form. */
export function formatPhone(e164: string): string {
  const us = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return us ? `(${us[1]}) ${us[2]}-${us[3]}` : e164;
}

/** Contact numbers from the environment; anything not in E.164 form is treated as not configured. */
export function contactFromEnv(env: SiteEnv): Contact {
  const phone = env.BUSINESS_PHONE?.trim();
  const whatsapp = env.BUSINESS_WHATSAPP?.trim();
  const validPhone = phone && E164.test(phone) ? phone : null;
  const validWhatsapp = whatsapp && E164.test(whatsapp) ? whatsapp : null;
  return {
    phoneTel: validPhone,
    phoneDisplay: validPhone && formatPhone(validPhone),
    whatsappUrl: validWhatsapp && `https://wa.me/${validWhatsapp.slice(1)}`,
  };
}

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
