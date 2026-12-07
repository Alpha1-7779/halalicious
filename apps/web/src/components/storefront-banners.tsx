import { ReserveLink } from "@/components/sale/reserve-link";
import { getSite } from "@/lib/api";

export async function StorefrontBanners() {
  // Optional site notices should not block the location and catalog routes.
  const site = await getSite().catch(() => null);
  if (!site) return null;

  return (
    <>
      {site.announcement && (
        <p className="bg-demo-saf px-4 py-2.5 text-center font-bold wrap-anywhere text-demo-ox2">
          {site.announcement}
        </p>
      )}
      {site.seasonalSale && (
        <ReserveLink variant="bar" title={site.seasonalSale.name} />
      )}
    </>
  );
}
