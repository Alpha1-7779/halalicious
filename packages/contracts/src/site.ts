// Site-wide owner settings shown on the storefront: the seasonal sale (Qurbani or any large
// pre-order sale), a short announcement, and contact numbers.

import { z } from "zod";
import { Cents } from "./money";

/** One thing customers can reserve in a seasonal sale. Weights are the owner's expectation; the final
 * price is agreed at pickup after weighing. null = not given yet ("to be confirmed"). */
export const SeasonalSaleItem = z
  .object({
    label: z.string().trim().min(1).max(80),
    minLb: z.number().positive().max(2000).nullable(),
    maxLb: z.number().positive().max(2000).nullable(),
    pricePerLbCents: Cents.nullable(),
  })
  .refine((i) => i.minLb === null || i.maxLb === null || i.minLb <= i.maxLb, {
    message: "minLb must not be more than maxLb",
    path: ["maxLb"],
  });
export type SeasonalSaleItem = z.infer<typeof SeasonalSaleItem>;

/** Owner setting `seasonal_sale`. When `on`, the top bar, home panel and Reserve panel show it. */
export const SeasonalSale = z.object({
  on: z.boolean(),
  /** Short label for the top bar and navigation, e.g. "Qurbani". */
  navLabel: z.string().trim().min(1).max(30),
  /** Headline, e.g. "Qurbani pre-orders are open". */
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500),
  items: z.array(SeasonalSaleItem).min(1).max(20),
});
export type SeasonalSale = z.infer<typeof SeasonalSale>;

/** Owner setting `announcement`: a short notice bar; empty = hidden. */
export const Announcement = z.string().trim().max(200);

export const Contact = z.object({
  /** For tel: links, E.164, e.g. "+14805550101". null = not configured. */
  phoneTel: z.string().nullable(),
  /** For display, e.g. "(480) 555-0101". */
  phoneDisplay: z.string().nullable(),
  /** WhatsApp chat link (https://wa.me/<digits>), without a message. null = not configured. */
  whatsappUrl: z.url().nullable(),
});
export type Contact = z.infer<typeof Contact>;

export interface BusinessContactEnv {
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
export function contactFromEnv(env: BusinessContactEnv): Contact {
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

export const SiteResponse = z.object({
  /** null when the sale is switched off or not set up. */
  seasonalSale: SeasonalSale.omit({ on: true }).nullable(),
  /** null when there is no announcement. */
  announcement: z.string().nullable(),
  contact: Contact,
});
export type SiteResponse = z.infer<typeof SiteResponse>;
