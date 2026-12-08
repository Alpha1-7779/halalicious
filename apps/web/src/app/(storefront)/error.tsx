"use client";

import { useContext } from "react";
import { StorefrontContactContext } from "@/components/storefront-contact-provider";
import { Button, ButtonLink } from "@/components/ui/button";

export default function StorefrontError() {
  const contact = useContext(StorefrontContactContext);

  return (
    <main id="main-content" className="mx-auto max-w-6xl px-4 py-12 sm:px-8">
      <h1>We couldn’t load this page</h1>
      <p role="status" className="mt-3 text-lg text-demo-mute">Try again or call us for pickup information.</p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Button onClick={() => window.location.reload()}>Try again</Button>
        {contact && (
          <ButtonLink href={`tel:${contact.phoneTel}`} variant="secondary">
            Call {contact.phoneDisplay}
          </ButtonLink>
        )}
      </div>
    </main>
  );
}
