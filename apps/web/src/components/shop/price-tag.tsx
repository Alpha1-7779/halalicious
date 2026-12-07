import { formatUsd } from "@halalicious/contracts";

export function PriceTag({
  priceCents,
  regularPriceCents,
  unit,
}: {
  priceCents: number | null;
  regularPriceCents?: number | null;
  unit: "lb" | "pc" | "pack";
}) {
  if (priceCents === null) {
    return <span className="font-heading text-lg font-bold text-demo-ink">Ask for price</span>;
  }

  return (
    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      {regularPriceCents != null && (
        <>
          <span className="sr-only">Regular price</span>
          <s className="font-heading font-bold text-demo-mute">{formatUsd(regularPriceCents)}</s>
          <span className="sr-only">Special price</span>
        </>
      )}
      <span className="font-heading text-xl font-bold text-demo-ink">{formatUsd(priceCents)}</span>
      <span className="font-semibold text-demo-mute">/ {unit}</span>
    </span>
  );
}
