"use client";

import { Button } from "@/components/ui/button";

export default function StyleguideError({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-8">
      <h1>The style guide couldn’t load</h1>
      <Button className="mt-5" onClick={reset}>Try again</Button>
    </main>
  );
}
