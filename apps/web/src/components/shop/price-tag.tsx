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
    return <span className="font-heading text-lg font-bold text-brand-green">Ask for price</span>;
  }

  return (
    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      {regularPriceCents != null && (
        <>
          <span className="sr-only">Regular price</span>
          <s className="font-heading font-bold text-brand-oxblood">{formatUsd(regularPriceCents)}</s>
          <span className="sr-only">Special price</span>
        </>
      )}
      <span className="font-heading text-xl font-bold text-brand-green">{formatUsd(priceCents)}</span>
      <span className="font-semibold text-brand-ink">/ {unit}</span>
    </span>
  );
}
