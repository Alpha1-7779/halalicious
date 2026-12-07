import { cookies } from "next/headers";
import Link from "next/link";
import { PickupTime } from "@/components/shop/pickup-time";
import { ProductCard } from "@/components/shop/product-card";
import { SunsetScene } from "@/components/sunset-scene";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { getCatalog, getLocations, getSpecials } from "@/lib/api";
import { LOCATION_COOKIE, nextPickup, preferredLocation, shopHref } from "@/lib/storefront";
import { ORDER_PHONE_DISPLAY, ORDER_PHONE_TEL } from "@/lib/storefront-contact";

export default async function HomePage() {
  const [locations, jar] = await Promise.all([getLocations(), cookies()]);
  const selected = preferredLocation(locations, jar.get(LOCATION_COOKIE)?.value);
  const [categories, specials, pickups] = await Promise.all([
    selected ? getCatalog(selected.id) : null,
    selected ? getSpecials(selected.id) : [],
    Promise.all(locations.map(nextPickup)),
  ]);

  return (
    <main id="main-content" className="mx-auto w-full max-w-6xl px-4 pb-14 sm:px-8">
      <section className="grid items-center gap-6 py-8 sm:py-12 lg:grid-cols-[2fr_3fr]">
        <div>
          <h1>Zabiha halal meat, Mesa and on the truck</h1>
          <p className="mt-4 max-w-lg text-lg text-demo-mute">
            Shop fresh goat, lamb and chicken at our Mesa storefront and pickup stops across Arizona.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <ButtonLink href={selected ? shopHref(selected.id) : "/locations"}>
              {selected ? "Browse the shop" : "Find a pickup location"}
            </ButtonLink>
            <ButtonLink href={`tel:${ORDER_PHONE_TEL}`} variant="secondary">Call {ORDER_PHONE_DISPLAY}</ButtonLink>
          </div>
        </div>
        <SunsetScene />
      </section>

      <section className="border-t border-demo-line py-8" aria-labelledby="pickup-heading">
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <h2 id="pickup-heading">Choose a pickup location</h2>
          <Link href="/locations" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">View locations and hours</Link>
        </div>
        {locations.length > 0 ? (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {locations.map((location, index) => (
              <li key={location.id}>
                <Link href={shopHref(location.id)} className="group block min-h-11 rounded-2xl border border-demo-mute bg-demo-card px-4 py-3">
                  <span className="block font-heading font-bold group-hover:underline">{location.name}</span>
                  <span className="mt-1 block text-demo-mute"><PickupTime pickup={pickups[index] ?? null} /></span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-4"><EmptyState title="No pickup locations are listed yet" /></div>
        )}
      </section>

      {selected && (
        <>
          <section className="border-t border-demo-line py-8" aria-labelledby="specials-heading">
            <h2 id="specials-heading">This week’s specials</h2>
            <p className="mt-2 text-demo-mute">{selected.name}</p>
            {specials.length > 0 ? (
              <ul
                aria-label="Current specials"
                tabIndex={0}
                className="mt-4 grid grid-flow-col auto-cols-[minmax(14rem,80%)] gap-3 overflow-x-auto rounded-lg p-2 pb-3 sm:auto-cols-[minmax(14rem,calc(50%_-_0.5rem))] lg:auto-cols-[minmax(14rem,calc(33.333%_-_0.5rem))]"
              >
                {specials.map((product) => <li key={product.id}><ProductCard product={product} /></li>)}
              </ul>
            ) : <p className="mt-3">No specials at this stop right now.</p>}
          </section>

          <section className="border-t border-demo-line pt-8" aria-labelledby="categories-heading">
            <h2 id="categories-heading">Shop by category</h2>
            {categories?.length ? (
              <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {categories.map((category) => (
                  <li key={category.id}>
                    <Link
                      href={`${shopHref(selected.id)}#category-${category.id}`}
                      className="flex h-full min-h-11 items-center justify-between gap-2 rounded-xl border border-demo-mute bg-demo-card px-3 py-3 font-bold hover:underline sm:px-4"
                    >
                      <span className="wrap-anywhere">{category.name}</span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-4"><EmptyState title="No items at this stop yet" /></div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
