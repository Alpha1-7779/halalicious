"use client";

import { Button, ButtonLink } from "@/components/ui/button";
import { ORDER_PHONE_DISPLAY, ORDER_PHONE_TEL } from "@/lib/storefront-contact";

export default function StorefrontError() {
  return (
    <main id="main-content" className="mx-auto max-w-6xl px-4 py-12 sm:px-8">
      <h1>We couldn’t load this page</h1>
      <p role="status" className="mt-3 text-lg text-demo-mute">Try again or call us for pickup information.</p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Button onClick={() => window.location.reload()}>Try again</Button>
        <ButtonLink href={`tel:${ORDER_PHONE_TEL}`} variant="secondary">Call {ORDER_PHONE_DISPLAY}</ButtonLink>
      </div>
    </main>
  );
}
