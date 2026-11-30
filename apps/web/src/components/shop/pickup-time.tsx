import { formatPickupDate, type nextPickup } from "@/lib/storefront";

export function PickupTime({ pickup }: { pickup: Awaited<ReturnType<typeof nextPickup>> }) {
  if (!pickup) return <span>No upcoming pickup times</span>;

  return (
    <span>
      Next pickup <time dateTime={pickup.startsAt}>{formatPickupDate(pickup.date)} at {pickup.label}</time>
    </span>
  );
}
