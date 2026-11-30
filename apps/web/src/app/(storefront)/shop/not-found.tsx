import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function LocationNotFound() {
  return (
    <main id="main-content" className="mx-auto max-w-xl px-4 py-12 sm:px-8">
      <h1 className="mb-6">Location unavailable</h1>
      <EmptyState
        title="This pickup location is unavailable"
        action={<ButtonLink href="/locations">Find a pickup location</ButtonLink>}
      />
    </main>
  );
}
