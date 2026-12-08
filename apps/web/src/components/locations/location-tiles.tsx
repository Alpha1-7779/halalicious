import type { LocationSummary } from "@halalicious/contracts";
import { PickupTime } from "@/components/shop/pickup-time";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { locationDirectionsHref, shopHref } from "@/lib/storefront";

export function LocationTiles({ locations, headingLevel }: { locations: LocationSummary[]; headingLevel: 2 | 3 }) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  if (!locations.length) return <EmptyState title="No locations are open right now" />;

  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {locations.map((location) => (
        <li key={location.id} className="min-w-0">
          <article id={`location-${location.id}`} className="flex h-full scroll-mt-4 flex-col gap-3 rounded-2xl border border-demo-line bg-demo-card p-5">
            <Badge tone={location.kind === "storefront" ? "saffron" : "truck"}>
              {location.kind === "storefront" ? "Storefront" : "Truck"}
            </Badge>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Heading className="min-w-0 max-w-full text-xl wrap-anywhere">{location.name}</Heading>
              {location.hasSpecials && <Badge tone="saffron">Special</Badge>}
            </div>
            <div className="space-y-1 wrap-anywhere text-demo-mute">
              <address className="not-italic">
                {location.address}<br />
                {location.city}, {location.state} {location.zip}
              </address>
              {!location.confirmed && <p>Sample address, to be confirmed</p>}
            </div>
            <p className="mt-auto rounded-xl bg-demo-bg px-3 py-2 font-semibold">
              <PickupTime pickup={location.nextPickup} />
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <ButtonLink href={shopHref(location.id)}>
                View menu<span className="sr-only"> · {location.name}</span>
              </ButtonLink>
              <a
                href={locationDirectionsHref(location)}
                className="inline-flex min-h-11 items-center px-2 font-bold underline underline-offset-4"
              >
                Directions<span className="sr-only"> to {location.name}</span>
              </a>
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
}
