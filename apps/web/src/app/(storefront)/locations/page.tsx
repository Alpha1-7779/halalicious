import type { LocationDetail, WeeklyHours } from "@halalicious/contracts";
import type { Metadata } from "next";
import { PickupTime } from "@/components/shop/pickup-time";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { getLocation, getLocations } from "@/lib/api";
import { formatHours, formatPickupDate, nextPickup, publicWebUrl, shopHref } from "@/lib/storefront";

export const metadata: Metadata = { title: "Pickup locations | Halalicious Meats" };

const weekdays: [keyof WeeklyHours, string][] = [
  ["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"],
  ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"],
];

async function LocationCard({ location }: { location: LocationDetail }) {
  const pickup = await nextPickup(location);
  const address = `${location.address}, ${location.city}, ${location.state} ${location.zip}`;
  const mapQuery = new URLSearchParams({ api: "1", query: address });
  const mapUrl = publicWebUrl(location.mapUrl) ?? `https://www.google.com/maps/search/?${mapQuery}`;
  const whatsappUrl = publicWebUrl(location.whatsappUrl);

  return (
    <article id={`location-${location.id}`} className="flex h-full scroll-mt-4 flex-col gap-4 rounded-2xl border border-demo-line bg-demo-card p-5 sm:p-6">
      <div className="space-y-2">
        <Badge tone={location.kind === "storefront" ? "saffron" : "truck"}>
          {location.kind === "storefront" ? "Storefront" : "Truck stop"}
        </Badge>
        <h2 className="wrap-anywhere">{location.name}</h2>
        <address className="not-italic text-demo-mute">
          {location.address}<br />
          {location.city}, {location.state} {location.zip}
        </address>
        {!location.confirmed && <p className="font-semibold text-demo-mute">Address pending confirmation</p>}
        <div className="flex flex-wrap gap-x-4">
          <a href={mapUrl} className="inline-flex min-h-11 items-center font-bold underline">View map<span className="sr-only"> for {location.name}</span></a>
          {whatsappUrl && <a href={whatsappUrl} className="inline-flex min-h-11 items-center font-bold underline">WhatsApp<span className="sr-only"> for {location.name}</span></a>}
        </div>
      </div>
      <p className="rounded-xl bg-demo-bg px-3 py-2 font-bold"><PickupTime pickup={pickup} /></p>
      <div>
        <h3>Weekly hours</h3>
        <dl className="mt-2 divide-y divide-demo-line text-demo-mute">
          {weekdays.map(([key, day]) => {
            const hours = location.weeklyHours[key];
            return (
              <div key={key} className="flex flex-wrap justify-between gap-x-3 py-1">
                <dt className="font-semibold">{day}</dt>
                <dd>{hours.open ? formatHours(hours) : "Closed"}</dd>
              </div>
            );
          })}
        </dl>
      </div>
      <div>
        <h3>Upcoming closures</h3>
        {location.closedDates.length ? (
          <ul className="mt-2 space-y-1 text-demo-mute">
            {location.closedDates.map(({ date, reason }) => (
              <li key={date} className="wrap-anywhere">
                <time dateTime={date}>{formatPickupDate(date)}</time>{reason && ` · ${reason}`}
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-pretty text-demo-mute">No closures listed in the upcoming pickup window.</p>}
      </div>
      <ButtonLink href={shopHref(location.id)} className="mt-auto self-start">
        Shop this location<span className="sr-only"> · {location.name}</span>
      </ButtonLink>
    </article>
  );
}

export default async function LocationsPage() {
  const locations = await getLocations();
  const details = (await Promise.all(locations.map(({ id }) => getLocation(id)))).filter((location) => location !== null);

  return (
    <main id="main-content" className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-8">
      <h1>Pickup locations</h1>
      <p id="pickup-hours" className="mt-3 scroll-mt-4 text-lg text-demo-mute">
        Find the Mesa storefront or a truck stop near you. All hours are Arizona time.
      </p>
      {details.length > 0 ? (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {details.map((location) => <li key={location.id} className="min-w-0"><LocationCard location={location} /></li>)}
        </ul>
      ) : (
        <div className="mt-6"><EmptyState title="No pickup locations are listed yet" /></div>
      )}
    </main>
  );
}
