import { contactFromEnv, formatPhone, type BusinessContactEnv } from "@halalicious/contracts";

const PUBLIC_ORDER_PHONE = "+17867992186";

export function resolveStorefrontContact(env: BusinessContactEnv) {
  const { phoneTel, phoneDisplay, whatsappUrl } = contactFromEnv(env);
  const callNumber = phoneTel ?? PUBLIC_ORDER_PHONE;
  return {
    phoneTel: callNumber,
    phoneDisplay: phoneDisplay ?? formatPhone(PUBLIC_ORDER_PHONE),
    whatsAppHref: whatsappUrl ?? `https://wa.me/${callNumber.slice(1)}`,
  };
}
