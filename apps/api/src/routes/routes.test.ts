import {
  CatalogResponse,
  ErrorResponse,
  ListLocationsResponse,
  LocationDetail,
  PickupDaysResponse,
  SiteResponse,
  SlotsResponse,
  SpecialsResponse,
  type CatalogProduct,
  type LocationDetail as LocationDetailT,
} from "@halalicious/contracts";
import { LocationNotFoundError, logger } from "@halalicious/core";
import pino from "pino";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import type { ApiServices } from "./services";

const TOKEN = "test-service-token";
const auth = { headers: { "x-service-token": TOKEN } };

const mesa: LocationDetailT = {
  id: "mesa",
  kind: "storefront",
  name: "Mesa Storefront",
  address: "100 Example St",
  city: "Mesa",
  state: "AZ",
  zip: "85201",
  mapUrl: null,
  whatsappUrl: null,
  confirmed: true,
  hasSpecials: true,
  nextPickup: { date: "2026-12-05", from: "10:00", to: "19:00", startsAt: "2026-12-05T23:30:00.000Z", label: "4:30 PM" },
  todayHours: { from: "10:00", to: "19:00" },
  nextOpenDay: { date: "2026-12-05", from: "10:00", to: "19:00" },
  weeklyHours: Object.fromEntries(
    ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].map((d) => [d, { open: true, from: "10:00", to: "19:00" }]),
  ) as LocationDetailT["weeklyHours"],
  slotMinutes: 30,
  daysAhead: 7,
  closedDates: [],
};

const product: CatalogProduct = {
  id: "8f14e45f-ceea-467f-a0e6-3f1c2b7d9a10",
  plu: 105,
  name: "Example Thighs",
  description: null,
  unit: "lb",
  priceCents: 499,
  regularPriceCents: 549,
  specialEndsAt: null,
  minQty: 0.5,
  stepQty: 0.5,
  options: [{ id: "cut", label: "Cut", choices: ["Whole / uncut"] }],
  imageUrl: null,
};

const notFound = (id: string) => Promise.reject(new LocationNotFoundError(id));

function fakeServices(overrides: Partial<ApiServices> = {}): ApiServices {
  return {
    listLocations: vi.fn(async () => {
      const { weeklyHours, slotMinutes, daysAhead, closedDates, ...summary } = mesa;
      return [summary];
    }),
    getLocation: vi.fn(async (id: string) => (id === "mesa" ? mesa : notFound(id))),
    getLocationSlots: vi.fn(async (id: string) =>
      id === "mesa" ? [{ startsAt: "2026-12-05T23:30:00.000Z", label: "4:30 PM" }] : notFound(id),
    ),
    getCatalog: vi.fn(async (id: string) =>
      id === "mesa"
        ? [{ id: "1c0b2f4e-8f1a-4b8e-9a51-7d3a2c1e0f99", slug: "chicken", name: "Chicken", products: [product] }]
        : notFound(id),
    ),
    getSpecials: vi.fn(async (id: string) => (id === "mesa" ? [product] : notFound(id))),
    getPickupDays: vi.fn(async (id: string) =>
      id === "mesa"
        ? [
            { date: "2026-12-05", label: "Sat, Dec 5", available: true, windows: [{ from: "10:00", to: "19:00" }] },
            { date: "2026-12-06", label: "Sun, Dec 6", available: false, windows: [] },
          ]
        : notFound(id),
    ),
    getSiteInfo: vi.fn(async () => ({
      seasonalSale: {
        navLabel: "Qurbani",
        name: "Qurbani pre-orders are open",
        description: "Reserve for Eid.",
        items: [{ label: "Whole goat (Qurbani)", minLb: null, maxLb: null, pricePerLbCents: null }],
      },
      announcement: null,
      contact: { phoneTel: "+14805550101", phoneDisplay: "(480) 555-0101", whatsappUrl: "https://wa.me/14805550100" },
    })),
    ...overrides,
  };
}

const app = (services = fakeServices()) => createApp({ serviceToken: TOKEN, services });

const ROUTES = [
  "/api/v1/locations",
  "/api/v1/locations/mesa",
  "/api/v1/locations/mesa/slots?date=2026-12-05",
  "/api/v1/catalog?locationId=mesa",
  "/api/v1/specials?locationId=mesa",
  "/api/v1/locations/mesa/pickup-days",
  "/api/v1/site",
];

describe("service token", () => {
  it.each(ROUTES)("%s rejects a missing token", async (path) => {
    const res = await app().request(path);
    expect(res.status).toBe(401);
  });

  it.each(ROUTES)("%s rejects a wrong token", async (path) => {
    const res = await app().request(path, { headers: { "x-service-token": "wrong" } });
    expect(res.status).toBe(401);
  });
});

describe("GET /api/v1/locations", () => {
  it("lists locations in the contract shape", async () => {
    const res = await app().request("/api/v1/locations", auth);
    expect(res.status).toBe(200);
    expect(ListLocationsResponse.parse(await res.json()).locations[0]).toMatchObject({ id: "mesa", hasSpecials: true });
  });
});

describe("GET /api/v1/locations/:id", () => {
  it("returns one location", async () => {
    const res = await app().request("/api/v1/locations/mesa", auth);
    expect(res.status).toBe(200);
    expect(LocationDetail.parse(await res.json()).weeklyHours.mon.open).toBe(true);
  });

  it("returns 404 LOCATION_NOT_FOUND for an unknown or hidden location", async () => {
    const res = await app().request("/api/v1/locations/tempe", auth);
    expect(res.status).toBe(404);
    expect(ErrorResponse.parse(await res.json()).error.code).toBe("LOCATION_NOT_FOUND");
  });

  it("rejects a malformed id with 400 before calling the service", async () => {
    const services = fakeServices();
    const res = await app(services).request("/api/v1/locations/Mesa%20Store", auth);
    expect(res.status).toBe(400);
    expect(ErrorResponse.parse(await res.json()).error.code).toBe("VALIDATION");
    expect(services.getLocation).not.toHaveBeenCalled();
  });
});

describe("GET /api/v1/locations/:id/slots", () => {
  it("returns the day's open slots", async () => {
    const services = fakeServices();
    const res = await app(services).request("/api/v1/locations/mesa/slots?date=2026-12-05", auth);
    expect(res.status).toBe(200);
    expect(SlotsResponse.parse(await res.json())).toEqual({
      locationId: "mesa",
      date: "2026-12-05",
      slots: [{ startsAt: "2026-12-05T23:30:00.000Z", label: "4:30 PM" }],
    });
    expect(services.getLocationSlots).toHaveBeenCalledWith("mesa", "2026-12-05");
  });

  it.each(["", "?date=", "?date=2026-13-01", "?date=2026-02-30", "?date=tomorrow"])(
    "rejects a bad date (%s) with 400 VALIDATION",
    async (qs) => {
      const services = fakeServices();
      const res = await app(services).request(`/api/v1/locations/mesa/slots${qs}`, auth);
      expect(res.status).toBe(400);
      const body = ErrorResponse.parse(await res.json());
      expect(body.error.code).toBe("VALIDATION");
      expect(body.error.details?.[0]?.path).toBe("date");
      expect(services.getLocationSlots).not.toHaveBeenCalled();
    },
  );

  it("returns 404 for a hidden location", async () => {
    const res = await app().request("/api/v1/locations/tempe/slots?date=2026-12-05", auth);
    expect(res.status).toBe(404);
  });
});

describe("GET /api/v1/locations/:id/pickup-days", () => {
  it("returns the location's days, available or not", async () => {
    const services = fakeServices();
    const res = await app(services).request("/api/v1/locations/mesa/pickup-days", auth);
    expect(res.status).toBe(200);
    const body = PickupDaysResponse.parse(await res.json());
    expect(body.locationId).toBe("mesa");
    expect(body.days.map((d) => d.available)).toEqual([true, false]);
    expect(services.getPickupDays).toHaveBeenCalledWith("mesa");
  });

  it("returns 404 LOCATION_NOT_FOUND for a hidden location", async () => {
    const res = await app().request("/api/v1/locations/tempe/pickup-days", auth);
    expect(res.status).toBe(404);
    expect(ErrorResponse.parse(await res.json()).error.code).toBe("LOCATION_NOT_FOUND");
  });

  it("rejects a malformed id with 400 before calling the service", async () => {
    const services = fakeServices();
    const res = await app(services).request("/api/v1/locations/Mesa%20Store/pickup-days", auth);
    expect(res.status).toBe(400);
    expect(services.getPickupDays).not.toHaveBeenCalled();
  });
});

describe("GET /api/v1/site", () => {
  it("returns the seasonal sale, announcement and contact numbers", async () => {
    const res = await app().request("/api/v1/site", auth);
    expect(res.status).toBe(200);
    const body = SiteResponse.parse(await res.json());
    expect(body.seasonalSale?.navLabel).toBe("Qurbani");
    expect(body.contact.whatsappUrl).toBe("https://wa.me/14805550100");
  });

  it("returns a null sale when it is switched off", async () => {
    const services = fakeServices({
      getSiteInfo: vi.fn(async () => ({
        seasonalSale: null,
        announcement: null,
        contact: { phoneTel: null, phoneDisplay: null, whatsappUrl: null },
      })),
    });
    const res = await app(services).request("/api/v1/site", auth);
    expect(SiteResponse.parse(await res.json()).seasonalSale).toBeNull();
  });
});

describe("GET /api/v1/catalog and /specials", () => {
  it("returns the catalog for a location", async () => {
    const res = await app().request("/api/v1/catalog?locationId=mesa", auth);
    expect(res.status).toBe(200);
    const body = CatalogResponse.parse(await res.json());
    expect(body.locationId).toBe("mesa");
    expect(body.categories[0]?.products[0]).toMatchObject({ priceCents: 499, regularPriceCents: 549 });
  });

  it("returns the specials for a location", async () => {
    const res = await app().request("/api/v1/specials?locationId=mesa", auth);
    expect(res.status).toBe(200);
    expect(SpecialsResponse.parse(await res.json()).products).toHaveLength(1);
  });

  it.each(["/api/v1/catalog", "/api/v1/specials"])("%s requires a valid locationId", async (path) => {
    for (const qs of ["", "?locationId=", "?locationId=MESA"]) {
      const res = await app().request(`${path}${qs}`, auth);
      expect(res.status).toBe(400);
      expect(ErrorResponse.parse(await res.json()).error.code).toBe("VALIDATION");
    }
  });

  it.each(["/api/v1/catalog", "/api/v1/specials"])("%s returns 404 for a hidden location", async (path) => {
    const res = await app().request(`${path}?locationId=tempe`, auth);
    expect(res.status).toBe(404);
    expect(ErrorResponse.parse(await res.json()).error.code).toBe("LOCATION_NOT_FOUND");
  });
});

describe("unexpected errors", () => {
  it("return a generic 500 without leaking the internal message", async () => {
    vi.spyOn(logger, "error").mockImplementationOnce(() => {}); // keep the synthetic secret out of test output
    const services = fakeServices({
      getCatalog: vi.fn(async () => {
        throw new Error("connection to 10.0.0.5 refused, password=hunter2");
      }),
    });
    const res = await app(services).request("/api/v1/catalog?locationId=mesa", auth);
    expect(res.status).toBe(500);
    const body = ErrorResponse.parse(await res.json());
    expect(body.error.code).toBe("INTERNAL");
    expect(JSON.stringify(body)).not.toMatch(/10\.0\.0\.5|hunter2/);
    expect(res.headers.get("x-request-id")).toBeTruthy();
  });

  it("log the request id and error type but never the secret", async () => {
    const logError = vi.spyOn(logger, "error").mockImplementation(() => {});
    try {
      const services = fakeServices({
        getCatalog: vi.fn(async () => {
          throw new Error("connect postgres://halal:hunter2@db.internal/app failed, password=hunter2");
        }),
      });
      const res = await app(services).request("/api/v1/catalog?locationId=mesa&phone=4805550101", auth);
      expect(res.status).toBe(500);

      expect(logError).toHaveBeenCalledOnce();
      // Run the logged `err` through the logger's real serializer: that is what reaches stdout.
      const serializers = (logger as unknown as Record<symbol, { err: (err: unknown) => unknown }>)[
        pino.symbols.serializersSym
      ];
      const fields = logError.mock.calls[0]?.[0] as unknown as { err: unknown; requestId: string; path: string };
      const written = { ...fields, err: serializers!.err(fields.err) };
      const logged = JSON.stringify([written, logError.mock.calls[0]?.[1]]);
      expect(logged).not.toContain("hunter2");
      expect(logged).not.toContain("4805550101"); // query string is not logged
      expect(logged).toContain(res.headers.get("x-request-id")!);
      // The type and stack must survive; scrubbing twice used to leave "NonError" and no stack.
      expect(written).toMatchObject({ err: { type: "Error", stack: expect.stringContaining("at ") }, path: "/api/v1/catalog" });
    } finally {
      logError.mockRestore();
    }
  });
});
