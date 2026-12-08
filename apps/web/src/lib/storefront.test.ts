import { describe, expect, it } from "vitest";
import type { LocationSummary } from "@halalicious/contracts";
import { formatPickupWindow, locationDirectionsHref } from "./storefront";

const location: LocationSummary = {
  id: "sample-truck",
  kind: "truck",
  name: "Sample truck",
  address: "10 Test Ave",
  city: "Mesa",
  state: "AZ",
  zip: "85201",
  mapUrl: null,
  whatsappUrl: null,
  confirmed: false,
  hasSpecials: false,
  nextPickup: null,
  todayHours: null,
  nextOpenDay: null,
};

describe("formatPickupWindow", () => {
  it("shows the published window rather than the first available slot", () => {
    expect(formatPickupWindow({
      date: "2026-12-12",
      from: "10:00",
      to: "16:00",
      startsAt: "2026-12-12T18:30:00Z",
      label: "11:30 AM",
    })).toBe("Sat, Dec 12 · 10:00 AM–4:00 PM");
  });

  it("keeps an Arizona evening window on its local date even when the slot is on the next UTC day", () => {
    expect(formatPickupWindow({
      date: "2026-07-03",
      from: "18:00",
      to: "20:30",
      startsAt: "2026-07-04T01:00:00Z",
      label: "6:00 PM",
    })).toBe("Fri, Jul 3 · 6:00 PM–8:30 PM");
  });
});

describe("locationDirectionsHref", () => {
  it.each(["https://example.com/maps/pickup", "http://example.com/maps/pickup"])(
    "uses the published web link %s",
    (mapUrl) => expect(locationDirectionsHref({ ...location, mapUrl })).toBe(mapUrl),
  );

  it.each([null, "", "example.com/path", "javascript:example()", "mailto:help@example.com"])(
    "falls back to an encoded address for %s",
    (mapUrl) => {
      const result = new URL(locationDirectionsHref({ ...location, mapUrl }));
      expect(result.origin + result.pathname).toBe("https://www.google.com/maps/search/");
      expect(result.searchParams.get("api")).toBe("1");
      expect(result.searchParams.get("query")).toBe("10 Test Ave, Mesa, AZ 85201");
    },
  );
});
