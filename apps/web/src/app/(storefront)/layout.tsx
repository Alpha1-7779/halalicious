import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { StorefrontBanners } from "@/components/storefront-banners";
import { StorefrontContactProvider } from "@/components/storefront-contact-provider";
import { resolveStorefrontContact } from "@/lib/storefront-contact";

export default async function StorefrontLayout({ children }: { children: ReactNode }) {
  // Read BUSINESS_* at request time so a static page cannot bake in build-time values.
  await connection();
  const { phoneTel, phoneDisplay, whatsAppHref } = resolveStorefrontContact({
    BUSINESS_PHONE: process.env.BUSINESS_PHONE,
    BUSINESS_WHATSAPP: process.env.BUSINESS_WHATSAPP,
  });

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:z-20 focus:inline-flex focus:min-h-11 focus:items-center focus:bg-demo-ox focus:px-4 focus:text-demo-on-ox">
        Skip to content
      </a>
      <Header locationsHref="/locations" />
      <Suspense fallback={null}><StorefrontBanners /></Suspense>
      <div className="flex-1">
        <StorefrontContactProvider contact={{ phoneTel, phoneDisplay }}>{children}</StorefrontContactProvider>
      </div>
      <Footer locationsHref="/locations" hoursHref="/locations#pickup-times" whatsAppHref={whatsAppHref} />
    </div>
  );
}
