import type { LocationSummary } from "@halalicious/contracts";

export const LOCATION_COOKIE = "hal_location";

export function shopHref(locationId: string) {
  return `/shop?${new URLSearchParams({ location: locationId })}`;
}

export function preferredLocation(locations: LocationSummary[], savedId: string | undefined) {
  return locations.find((location) => location.id === savedId) ?? locations[0];
}

const pickupDate = new Intl.DateTimeFormat("en-US", {
  weekday: "short", month: "short", day: "numeric", timeZone: "America/Phoenix",
});
const pickupTime = new Intl.DateTimeFormat("en-US", {
  hour: "numeric", minute: "2-digit", timeZone: "America/Phoenix",
});

export function formatPickupWindow({ date, from, to }: NonNullable<LocationSummary["nextPickup"]>) {
  const day = pickupDate.format(new Date(`${date}T00:00:00-07:00`));
  const [start, end] = [from, to].map((time) => pickupTime.format(new Date(`${date}T${time}:00-07:00`)));
  return `${day} · ${start}–${end}`;
}

export function locationDirectionsHref({ address, city, state, zip, mapUrl }: LocationSummary) {
  if (mapUrl) {
    try {
      const url = new URL(mapUrl);
      if (url.protocol === "https:" || url.protocol === "http:") return url.href;
    } catch {
      // Fall back to the location's address if the saved link is malformed.
    }
  }

  const query = new URLSearchParams({ api: "1", query: `${address}, ${city}, ${state} ${zip}` });
  return `https://www.google.com/maps/search/?${query}`;
}
