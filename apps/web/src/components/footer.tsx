import Link from "next/link";

export function Footer({
  locationsHref,
  hoursHref,
  whatsAppHref,
}: {
  locationsHref: string;
  hoursHref: string;
  whatsAppHref: string;
}) {
  const links = [
    { label: "Locations", href: locationsHref },
    { label: "Pickup hours", href: hoursHref },
    { label: "WhatsApp", href: whatsAppHref },
  ];

  return (
    <footer className="bg-brand-oxblood text-brand-cream">
      <div className="mx-auto flex max-w-6xl flex-col gap-x-12 gap-y-3 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div>
          <p className="font-heading text-lg font-black">Halalicious Meats</p>
          <p className="text-brand-gold">Meat on Wheels</p>
        </div>
        <nav aria-label="Footer navigation">
          <ul className="flex flex-wrap gap-x-5">
            {links.map(({ label, href }) => (
              <li key={label}>
                <Link
                  href={href}
                  className="inline-flex min-h-11 items-center rounded-sm font-bold hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-saffron"
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
