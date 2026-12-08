import type { Metadata } from "next";
import { LocationTiles } from "@/components/locations/location-tiles";
import { getLocations } from "@/lib/api";

export const metadata: Metadata = { title: "Pickup locations | Halalicious Meats" };

export default async function LocationsPage() {
  const locations = await getLocations();

  return (
    <main id="main-content" className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-8">
      <h1>Choose your location</h1>
      <p id="pickup-times" className="mt-3 scroll-mt-4 text-lg text-demo-mute">
        Pick the store or truck where you will pick up. All pickup times are Arizona time.
      </p>
      <div className="mt-6"><LocationTiles locations={locations} headingLevel={2} /></div>
    </main>
  );
}
