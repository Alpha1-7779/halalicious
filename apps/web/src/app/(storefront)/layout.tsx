import type { ReactNode } from "react";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { ORDER_PHONE_TEL } from "@/lib/storefront-contact";

export default function StorefrontLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:z-20 focus:inline-flex focus:min-h-11 focus:items-center focus:bg-brand-green focus:px-4 focus:text-brand-cream">
        Skip to content
      </a>
      <Header locationsHref="/locations" />
      <div className="flex-1">{children}</div>
      <Footer locationsHref="/locations" hoursHref="/locations#pickup-hours" whatsAppHref={`https://wa.me/${ORDER_PHONE_TEL.slice(1)}`} />
    </div>
  );
}
