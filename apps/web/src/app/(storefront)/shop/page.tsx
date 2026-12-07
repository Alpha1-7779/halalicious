import { LocationId, type LocationSummary } from "@halalicious/contracts";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PickupTime } from "@/components/shop/pickup-time";
import { ProductCard } from "@/components/shop/product-card";
import { RememberLocation } from "@/components/shop/remember-location";
import { StorefrontLoading } from "@/components/shop/storefront-loading";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { getCatalog, getLocations } from "@/lib/api";
import { LOCATION_COOKIE, nextPickup, preferredLocation, shopHref } from "@/lib/storefront";

export const metadata: Metadata = { title: "Shop | Halalicious Meats" };

async function ShopContent({ locations, selected, remember }: {
  locations: LocationSummary[];
  selected: LocationSummary;
  remember: boolean;
}) {
  const [categories, pickup] = await Promise.all([getCatalog(selected.id), nextPickup(selected)]);
  if (!categories) notFound();

  return (
    <main id="main-content" className="mx-auto w-full max-w-6xl px-4 pb-14 pt-8 sm:px-8">
      {remember && <RememberLocation cookieName={LOCATION_COOKIE} locationId={selected.id} />}
      <h1>Shop {selected.name}</h1>
      <p className="mt-3 text-lg text-demo-mute"><PickupTime pickup={pickup} /></p>
      <Link href={`/locations#location-${selected.id}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Address and hours</Link>
      <nav aria-label="Shop by pickup location" className="mt-3">
        <ul className="flex flex-wrap gap-2">
          {locations.map((location) => {
            const current = selected.id === location.id;
            return (
              <li key={location.id}>
                <ButtonLink href={shopHref(location.id)} variant={current ? "primary" : "secondary"} aria-current={current ? "page" : undefined}>
                  {location.name}
                </ButtonLink>
              </li>
            );
          })}
        </ul>
      </nav>

      {categories.length > 0 ? (
        <>
          <p id="ordering-status" className="sr-only">Ordering opens soon</p>
          <nav aria-label="Product categories" className="sticky top-0 z-10 mt-5 border-y border-demo-line bg-demo-bg">
            <ul className="flex gap-2 overflow-x-auto px-2 py-2">
              {categories.map((category) => (
                <li key={category.id} className="shrink-0">
                  <a href={`#category-${category.id}`} className="inline-flex min-h-11 items-center rounded-full border border-demo-mute bg-demo-card px-4 font-bold hover:underline focus-visible:-outline-offset-4 focus-visible:outline-demo-inset-focus focus-visible:shadow-none">
                    {category.name}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          {categories.map((category) => (
            <section key={category.id} id={`category-${category.id}`} aria-labelledby={`heading-${category.id}`} className="mt-8 scroll-mt-20">
              <h2 id={`heading-${category.id}`}>{category.name}</h2>
              <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {category.products.map((product) => <li key={product.id} className="min-w-0"><ProductCard product={product} showOrdering /></li>)}
              </ul>
            </section>
          ))}
        </>
      ) : (
        <div className="mt-6"><EmptyState title="No items at this stop yet" /></div>
      )}
    </main>
  );
}

export default async function ShopPage({ searchParams }: {
  searchParams: Promise<{ location?: string | string[] }>;
}) {
  const { location } = await searchParams;
  const explicit = location === undefined ? undefined : LocationId.safeParse(location);
  if (explicit && !explicit.success) notFound();

  const [locations, jar] = await Promise.all([getLocations(), cookies()]);
  const selected = explicit
    ? locations.find(({ id }) => id === explicit.data)
    : preferredLocation(locations, jar.get(LOCATION_COOKIE)?.value);
  // Check visibility before the loading boundary can send a successful response.
  if (explicit && !selected) notFound();
  if (!selected) {
    return (
      <main id="main-content" className="mx-auto max-w-6xl px-4 py-10 sm:px-8">
        <h1>Shop</h1>
        <div className="mt-6"><EmptyState title="No items at this stop yet" action={<ButtonLink href="/locations">View pickup locations</ButtonLink>} /></div>
      </main>
    );
  }

  return (
    <Suspense key={selected.id} fallback={<StorefrontLoading label="Loading the catalog" />}>
      <ShopContent locations={locations} selected={selected} remember={Boolean(explicit)} />
    </Suspense>
  );
}
