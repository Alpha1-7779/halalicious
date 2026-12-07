import Image from "next/image";
import Link from "next/link";

export function Header({ locationsHref }: { locationsHref: string }) {
  return (
    <header className="bg-demo-ox text-demo-on-ox">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 px-4 py-2 sm:px-8">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-2 rounded-sm py-1 focus-visible:shadow-none"
        >
          <Image src="/brand/logo-mark-160.webp" alt="" width={44} height={44} />
          <span className="font-heading text-base font-black sm:text-lg">Halalicious Meats</span>
        </Link>
        <nav aria-label="Main navigation" className="flex w-full flex-wrap justify-center gap-x-5 sm:w-auto">
          <Link
            href={locationsHref}
            className="inline-flex min-h-11 items-center rounded-sm font-bold hover:underline focus-visible:shadow-none"
          >
            Locations
          </Link>
          <Link
            href="/#how"
            className="inline-flex min-h-11 items-center rounded-sm font-bold hover:underline focus-visible:shadow-none"
          >
            How it works
          </Link>
        </nav>
      </div>
    </header>
  );
}
