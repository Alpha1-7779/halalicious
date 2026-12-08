import Image from "next/image";
import Link from "next/link";
import { LocationTiles } from "@/components/locations/location-tiles";
import { SeasonalSalePanel } from "@/components/sale/seasonal-sale-panel";
import { ButtonAnchor } from "@/components/ui/button";
import { getLocations, getSite } from "@/lib/api";
import { adminPlaceholder } from "@/lib/placeholders";

const orderSteps = [
  {
    title: "Choose your stop",
    description: "Our storefront, or one of our trucks around the Valley.",
  },
  {
    title: "Build your order",
    description: 'Pick your cuts by the pound. Add notes like "cut curry size" or "skin off".',
  },
  {
    title: "Place your order",
    description: "Place your order online. We confirm your pickup time, cut it fresh and have it ready when you arrive.",
  },
];

export default async function HomePage() {
  const [locations, site] = await Promise.all([
    getLocations(),
    getSite().catch(() => null),
  ]);
  const seasonalSale = site?.seasonalSale;

  return (
    <main id="main-content">
      <section className="bg-linear-to-br from-demo-on-ox to-demo-cream text-demo-ox [--demo-focus-edge:var(--color-demo-ox)]">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-5 px-4 py-7 sm:gap-6 sm:px-8 sm:py-10 lg:grid-cols-2 lg:gap-12 lg:py-14">
          <div>
            <h1 className="max-w-[15ch] text-balance text-[clamp(2.5rem,6vw,4.5rem)]">Fresh Zabiha halal meat, on wheels.</h1>
            <p className="mt-4 max-w-[39ch] text-pretty text-lg sm:text-xl">
              Hand-cut chicken, lamb, goat and beef from our Mesa storefront and trucks across the Valley.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <ButtonAnchor href="#home-locations">Choose your location</ButtonAnchor>
              <Link
                href="#how"
                className="inline-flex min-h-11 items-center justify-center rounded-full border border-demo-ox px-5 py-2 font-bold hover:bg-demo-on-ox"
              >
                How it works
              </Link>
            </div>
            <div className="mt-6 flex items-start gap-3">
              <svg aria-hidden="true" width="32" height="32" viewBox="0 0 56 56" className="shrink-0">
                <circle cx="28" cy="28" r="28" className="fill-demo-leaf" />
                <path d="m17 28 8 8 14-16" fill="none" className="stroke-demo-on-rust" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <div>
                <h2 className="text-lg">Zabiha halal, every cut</h2>
                <p className="mt-1 max-w-[39ch] text-pretty text-sm">Hand-slaughtered and hand-cut, sold fresh from our own store and trucks.</p>
              </div>
            </div>
          </div>
          <Image
            src="/brand/logo-mark.webp"
            alt=""
            width={640}
            height={597}
            sizes="(min-width: 1024px) 400px, (min-width: 640px) 320px, 176px"
            className="mx-auto h-auto w-44 max-w-full sm:w-80 lg:w-100"
            loading="eager"
          />
        </div>
      </section>

      <div className="mx-auto w-full max-w-6xl px-4 pb-14 sm:px-8">
        {seasonalSale && (
          <SeasonalSalePanel
            title={seasonalSale.name}
            description={seasonalSale.description || adminPlaceholder("Description")}
          />
        )}

        <section id="home-locations" aria-labelledby="locations-heading" tabIndex={-1} className="mt-8 scroll-mt-4">
          <h2 id="locations-heading">Choose your location</h2>
          <div className="mt-5"><LocationTiles locations={locations} headingLevel={3} /></div>
        </section>

        <section id="how" aria-labelledby="how-heading" className="mt-10 scroll-mt-4 border-t border-demo-line pt-8 sm:mt-12 sm:pt-10">
          <h2 id="how-heading">Order in three steps</h2>
          <ol className="mt-6 grid gap-5 sm:grid-cols-3">
            {orderSteps.map(({ title, description }) => (
              <li key={title} className="border-t-4 border-demo-saf pt-4">
                <h3>{title}</h3>
                <p className="mt-2 text-pretty text-demo-mute">{description}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </main>
  );
}
