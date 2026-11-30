import type { IsoDate, LocationSummary } from "@halalicious/contracts";
import { getPickupSlots } from "@/lib/api";

export const LOCATION_COOKIE = "hal_location";

export function shopHref(locationId: string) {
  return `/shop?${new URLSearchParams({ location: locationId })}`;
}

export function preferredLocation(locations: LocationSummary[], savedId: string | undefined) {
  return locations.find((location) => location.id === savedId) ?? locations[0];
}

export async function nextPickup(location: LocationSummary) {
  const date = location.nextOpenDay?.date;
  if (!date) return null;

  const [slot] = await getPickupSlots(location.id, date);
  return slot ? { date, ...slot } : null;
}

const pickupDate = new Intl.DateTimeFormat("en-US", {
  weekday: "short", month: "short", day: "numeric", timeZone: "America/Phoenix",
});
const pickupTime = new Intl.DateTimeFormat("en-US", {
  hour: "numeric", minute: "2-digit", timeZone: "America/Phoenix",
});

export function formatPickupDate(date: IsoDate) {
  return pickupDate.format(new Date(`${date}T00:00:00-07:00`));
}

export function formatHours({ from, to }: { from: string; to: string }) {
  return [from, to].map((time) => pickupTime.format(new Date(`2000-01-01T${time}:00-07:00`))).join(" – ");
}

export function publicWebUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}
