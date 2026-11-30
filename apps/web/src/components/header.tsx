import Image from "next/image";
import Link from "next/link";

export function Header({ locationsHref }: { locationsHref: string }) {
  return (
    <header className="bg-brand-green text-brand-cream">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 px-4 py-2 sm:px-8">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-2 rounded-sm py-1 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-saffron"
        >
          <Image src="/brand/logo-mark-160.webp" alt="" width={44} height={44} />
          <span className="font-heading text-base font-black sm:text-lg">Halalicious Meats</span>
        </Link>
        <nav aria-label="Main navigation">
          <Link
            href={locationsHref}
            className="inline-flex min-h-11 items-center rounded-sm font-bold hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-saffron"
          >
            Locations
          </Link>
        </nav>
      </div>
    </header>
  );
}
