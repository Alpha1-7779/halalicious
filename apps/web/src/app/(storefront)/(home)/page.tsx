import Image from "next/image";
import Link from "next/link";
import { LocationTiles } from "@/components/locations/location-tiles";
import { RESERVE_ANCHOR, ReserveLink } from "@/components/sale/reserve-link";
import { ButtonLink } from "@/components/ui/button";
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
        <div className="mx-auto grid w-full max-w-6xl items-center gap-6 px-4 py-10 sm:px-8 lg:grid-cols-2 lg:gap-12 lg:py-14">
          <div>
            <h1 className="max-w-[15ch] text-balance text-[clamp(2.5rem,6vw,4.5rem)]">Fresh Zabiha halal meat, on wheels.</h1>
            <p className="mt-4 max-w-[39ch] text-pretty text-lg sm:text-xl">
              Hand-cut chicken, lamb, goat and beef from our Mesa storefront and trucks across the Valley.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <ButtonLink href="/locations">Choose your location</ButtonLink>
              <Link
                href="#how"
                className="inline-flex min-h-11 items-center justify-center rounded-full border border-demo-ox px-5 py-2 font-bold hover:bg-demo-on-ox"
              >
                How it works
              </Link>
            </div>
          </div>
          <Image
            src="/brand/logo-mark.webp"
            alt=""
            width={640}
            height={597}
            sizes="(min-width: 1024px) 400px, (min-width: 640px) 320px, 232px"
            className="mx-auto h-auto w-58 max-w-full sm:w-80 lg:w-100"
            loading="eager"
          />
        </div>
      </section>

      <div className="mx-auto w-full max-w-6xl px-4 pb-14 sm:px-8">
        {seasonalSale && (
          <section id={RESERVE_ANCHOR} aria-labelledby="seasonal-heading" className="mt-8 grid scroll-mt-4 items-center gap-4 rounded-2xl bg-demo-ox px-5 py-6 text-demo-on-ox sm:grid-cols-[1fr_auto] sm:px-7">
            <div className="min-w-0">
              <h2 id="seasonal-heading" className="wrap-anywhere">{seasonalSale.name}</h2>
              <p className="mt-2 max-w-prose wrap-anywhere text-pretty">{seasonalSale.description || adminPlaceholder("Description")}</p>
            </div>
            <ReserveLink variant="button" />
          </section>
        )}

        <section id="how" aria-labelledby="how-heading" className="scroll-mt-4 py-10 sm:py-12">
          <h2 id="how-heading">Order in three steps</h2>
          <ol className="mt-6 grid gap-5 sm:grid-cols-3">
            {orderSteps.map(({ title, description }) => (
              <li key={title} className="border-t-4 border-demo-saf pt-4">
                <h3>{title}</h3>
                <p className="mt-2 text-pretty text-demo-mute">{description}</p>
              </li>
            ))}
          </ol>
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border border-demo-line bg-demo-card p-5 sm:p-6">
            <svg aria-hidden="true" width="56" height="56" viewBox="0 0 56 56" className="shrink-0">
              <circle cx="28" cy="28" r="28" className="fill-demo-leaf" />
              <path d="m17 28 8 8 14-16" fill="none" className="stroke-demo-on-rust" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <div>
              <h3>Zabiha halal, every cut</h3>
              <p className="mt-1 text-pretty text-demo-mute">Hand-slaughtered and hand-cut, sold fresh from our own store and trucks.</p>
            </div>
          </div>
        </section>

        <section aria-labelledby="locations-heading" className="border-t border-demo-line pt-8">
          <h2 id="locations-heading">Choose your location</h2>
          <div className="mt-5"><LocationTiles locations={locations} headingLevel={3} /></div>
        </section>
      </div>
    </main>
  );
}
