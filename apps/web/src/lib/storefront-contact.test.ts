import { expect, it } from "vitest";
import { resolveStorefrontContact } from "./storefront-contact";

const publicContact = {
  phoneTel: "+17867992186",
  phoneDisplay: "(786) 799-2186",
  whatsAppHref: "https://wa.me/17867992186",
};

it("uses the configured phone and separate WhatsApp number", () => {
  expect(resolveStorefrontContact({
    BUSINESS_PHONE: " +14805550101 ",
    BUSINESS_WHATSAPP: "+14805550102",
  })).toEqual({
    phoneTel: "+14805550101",
    phoneDisplay: "(480) 555-0101",
    whatsAppHref: "https://wa.me/14805550102",
  });
});

it("uses the public shop number for calls and WhatsApp when env is missing", () => {
  expect(resolveStorefrontContact({})).toEqual(publicContact);
});

it("rejects malformed phone and WhatsApp values", () => {
  expect(resolveStorefrontContact({
    BUSINESS_PHONE: "(480) 555-0101",
    BUSINESS_WHATSAPP: "+04805550102",
  })).toEqual(publicContact);
});

it.each([undefined, "", "https://example.com/"])("uses the configured phone for WhatsApp when its number is %s", (whatsapp) => {
  expect(resolveStorefrontContact({
    BUSINESS_PHONE: "+14805550101",
    BUSINESS_WHATSAPP: whatsapp,
  }).whatsAppHref).toBe("https://wa.me/14805550101");
});

it("uses a valid WhatsApp number independently of the phone fallback", () => {
  expect(resolveStorefrontContact({
    BUSINESS_PHONE: "invalid",
    BUSINESS_WHATSAPP: "+14805550102",
  })).toEqual({ ...publicContact, whatsAppHref: "https://wa.me/14805550102" });
});
