import type { CatalogProduct } from "@halalicious/contracts";
import { PriceTag } from "@/components/shop/price-tag";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function ProductCard({ product, showOrdering = false }: { product: CatalogProduct; showOrdering?: boolean }) {
  return (
    <article className="relative flex h-full min-w-0 flex-col gap-3 rounded-2xl border border-brand-green/20 bg-white p-5 wrap-anywhere">
      {product.regularPriceCents !== null && <Badge tone="gold">Special</Badge>}
      <h3>{product.name}</h3>
      {product.description && <p className="text-brand-ink">{product.description}</p>}
      {product.options.length > 0 && (
        <p className="text-sm text-brand-ink">Options: {product.options.map(({ label }) => label).join(", ")}</p>
      )}
      <div className="mt-auto">
        <PriceTag {...product} />
      </div>
      {showOrdering && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button disabled aria-describedby="ordering-status">Add</Button>
          <span aria-hidden="true" className="text-sm font-semibold text-brand-oxblood">Ordering opens soon</span>
        </div>
      )}
    </article>
  );
}
