import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { PriceTag } from "@/components/shop/price-tag";
import { SunsetScene } from "@/components/sunset-scene";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { CardSkeleton } from "@/components/ui/skeleton";
import { siteEnv } from "@/lib/site";

export const metadata: Metadata = {
  title: "Style guide | Halalicious Meats",
  robots: { index: false, follow: false },
};

const palette = [
  { name: "Green", value: "#14361F", color: "bg-brand-green" },
  { name: "Gold", value: "#D4A23A", color: "bg-brand-gold" },
  { name: "Oxblood", value: "#361E14", color: "bg-brand-oxblood" },
  { name: "Saffron", value: "#F7C21E", color: "bg-brand-saffron" },
  { name: "Cream", value: "#FBF6EA", color: "bg-brand-cream" },
  { name: "Ink", value: "#1B1B1B", color: "bg-brand-ink" },
];

const products = [
  { name: "Rosemary chicken", priceCents: 899, unit: "lb" },
  { name: "Pepper lamb patties", priceCents: 1199, regularPriceCents: 1499, unit: "pack" },
  { name: "Seasoned goat roast", priceCents: null, unit: "pc" },
] as const;

export default async function StyleguidePage() {
  await connection();
  if (siteEnv() === "production") notFound();

  return (
    <div className="flex min-h-dvh flex-col">
      <Header locationsHref="#example-location" />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 sm:px-8">
        <section className="grid items-center gap-7 border-b border-brand-green/20 py-9 sm:py-12 lg:grid-cols-[2fr_3fr]">
          <div>
            <h1>Halalicious style guide</h1>
            <p className="mt-3 max-w-sm text-lg text-brand-ink">
              Storefront components shown with fictional products and pickup details.
            </p>
            <ButtonLink href="#components" className="mt-5">Browse components</ButtonLink>
          </div>
          <SunsetScene />
        </section>

        <section className="border-b border-brand-green/20 py-9 sm:py-12" aria-labelledby="palette-heading">
          <h2 id="palette-heading">Color and type</h2>
          <div className="mt-5 grid gap-6 lg:grid-cols-[3fr_2fr]">
            <ul className="grid grid-cols-3 gap-3 sm:grid-cols-6">
              {palette.map(({ name, value, color }) => (
                <li key={name} className="min-w-0">
                  <div aria-hidden="true" className={`h-12 rounded-lg border border-brand-green/20 ${color}`} />
                  <p className="mt-1 font-bold">{name}</p>
                  <p className="text-sm text-brand-ink">{value}</p>
                </li>
              ))}
            </ul>
            <div className="border-l-2 border-brand-green pl-4">
              <p className="font-heading text-2xl font-black">Archivo</p>
              <p className="text-lg text-brand-ink">Source Sans 3</p>
            </div>
          </div>
        </section>

        <section className="border-b border-brand-green/20 py-9 sm:py-12" aria-labelledby="components">
          <h2 id="components" className="scroll-mt-6">Prices and actions</h2>
          <ul className="mt-5 grid gap-3 sm:grid-cols-3">
            {products.map(({ name, ...price }) => (
              <li key={name} className="flex flex-col gap-4 rounded-2xl border border-brand-green/20 bg-white p-5">
                <h3>{name}</h3>
                {"regularPriceCents" in price && <Badge tone="gold">Special</Badge>}
                <div className="mt-auto">
                  <PriceTag {...price} />
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <ButtonLink href="#example-location" variant="secondary">View pickup hours</ButtonLink>
            <Button disabled>Ordering opens soon</Button>
          </div>
        </section>

        <section id="example-location" className="scroll-mt-6 border-b border-brand-green/20 py-9 sm:py-12" aria-labelledby="location-heading">
          <div className="flex flex-wrap items-center gap-3">
            <h2 id="location-heading">Cactus Plaza pickup</h2>
            <Badge>Truck stop</Badge>
          </div>
          <p className="mt-3 text-lg text-brand-ink">Saturdays, 10 AM – 2 PM</p>
        </section>

        <section className="pt-9 sm:pt-12" aria-labelledby="states-heading">
          <h2 id="states-heading">Loading and empty states</h2>
          <div className="mt-5 grid items-start gap-4 sm:grid-cols-2">
            <div>
              <h3 className="mb-3">Loading</h3>
              <CardSkeleton label="Loading products" />
            </div>
            <div>
              <h3 className="mb-3">Empty</h3>
              <EmptyState
                title="No items at this stop yet"
                action={<ButtonLink href="#example-location" variant="secondary">View pickup hours</ButtonLink>}
              />
            </div>
          </div>
        </section>
      </main>
      <Footer
        locationsHref="#example-location"
        hoursHref="#example-location"
        whatsAppHref="https://wa.me/14805550123"
      />
    </div>
  );
}
