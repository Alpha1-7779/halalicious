import { getApiMeta } from "@/lib/api";

// Rendered per request so the status line reflects the live api.
export const dynamic = "force-dynamic";

const ORDER_PHONE_DISPLAY = "(786) 799-2186";
const ORDER_PHONE_TEL = "+17867992186";

export default async function HomePage() {
  const meta = await getApiMeta();

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col px-6 py-10">
      <header className="flex items-center gap-3">
        <span className="rounded-full bg-brand-green px-3 py-1 text-sm font-semibold text-brand-gold">
          Zabiha Halal
        </span>
        <span className="text-sm font-medium text-brand-orange">Meat on Wheels</span>
      </header>

      <section className="mt-10 flex-1">
        <h1 className="text-4xl font-bold leading-tight">Halalicious Meats</h1>
        <p className="mt-4 text-lg">
          Fresh, hand-slaughtered goat, lamb and chicken from our truck across the Phoenix area.
        </p>
        <p className="mt-6 rounded-xl border border-brand-gold/60 bg-white/70 p-4">
          Online ordering is coming soon. Until then, call or text to pre-order for pickup.
        </p>
        <a
          href={`tel:${ORDER_PHONE_TEL}`}
          className="mt-6 inline-flex min-h-12 items-center justify-center rounded-xl bg-brand-green px-6 text-lg font-semibold text-brand-cream"
        >
          Call or text {ORDER_PHONE_DISPLAY}
        </a>
      </section>

      <footer className="mt-12 text-xs text-brand-green/60">
        {meta ? `System OK · api ${meta.version}` : "System check: api unavailable"}
      </footer>
    </main>
  );
}
