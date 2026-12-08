import type { LocationSummary } from "@halalicious/contracts";
import { adminPlaceholder } from "@/lib/placeholders";
import { formatPickupWindow } from "@/lib/storefront";

export function PickupTime({ pickup }: { pickup: LocationSummary["nextPickup"] }) {
  if (!pickup) return <span>{adminPlaceholder("Pickup times")}</span>;

  return (
    <span>
      <span className="block text-sm text-demo-mute">Next pickup</span>
      <time dateTime={pickup.date}>{formatPickupWindow(pickup)}</time>
    </span>
  );
}
