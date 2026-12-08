import { Suspense, type ReactNode } from "react";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { StorefrontBanners } from "@/components/storefront-banners";
import { ORDER_PHONE_TEL } from "@/lib/storefront-contact";

export default function StorefrontLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:z-20 focus:inline-flex focus:min-h-11 focus:items-center focus:bg-demo-ox focus:px-4 focus:text-demo-on-ox">
        Skip to content
      </a>
      <Header locationsHref="/locations" />
      <Suspense fallback={null}><StorefrontBanners /></Suspense>
      <div className="flex-1">{children}</div>
      <Footer locationsHref="/locations" hoursHref="/locations#pickup-times" whatsAppHref={`https://wa.me/${ORDER_PHONE_TEL.slice(1)}`} />
    </div>
  );
}
