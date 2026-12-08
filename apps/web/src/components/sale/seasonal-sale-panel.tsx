"use client";

import { useEffect, useRef } from "react";
import { RESERVE_ANCHOR } from "./reserve-link";

export function SeasonalSalePanel({ title, description }: { title: string; description: string }) {
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    // A cross-page jump can reach the home loading state before this panel streams in.
    if (window.location.hash === `#${RESERVE_ANCHOR}`) {
      panel.current?.focus({ preventScroll: true });
      panel.current?.scrollIntoView({ block: "start" });
    }
  }, []);

  return (
    <section
      id={RESERVE_ANCHOR}
      ref={panel}
      aria-labelledby="seasonal-heading"
      tabIndex={-1}
      className="mt-8 scroll-mt-4 rounded-2xl bg-demo-ox px-5 py-6 text-demo-on-ox sm:px-7"
    >
      <h2 id="seasonal-heading" className="wrap-anywhere">{title}</h2>
      <p className="mt-2 max-w-prose wrap-anywhere text-pretty">{description}</p>
    </section>
  );
}
