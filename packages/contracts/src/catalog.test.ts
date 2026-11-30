import { describe, expect, it } from "vitest";
import { addDays, CatalogProduct, CatalogQuery, LocationId, phoenixDate, SlotsQuery } from "./index";

describe("phoenixDate", () => {
  it("is still the previous day until 07:00 UTC", () => {
    expect(phoenixDate(new Date("2026-12-01T06:59:59Z"))).toBe("2026-11-30");
    expect(phoenixDate(new Date("2026-12-01T07:00:00Z"))).toBe("2026-12-01");
  });

  it("uses UTC−7 in summer too (Arizona has no daylight saving)", () => {
    expect(phoenixDate(new Date("2026-07-04T06:30:00Z"))).toBe("2026-07-03");
  });
});

describe("addDays", () => {
  it("crosses month and year ends", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
  });
});

describe("query contracts", () => {
  it("accepts slug location ids and rejects anything else", () => {
    expect(LocationId.safeParse("queen-creek").success).toBe(true);
    for (const bad of ["", "Mesa", "mesa/../x", "mesa ", "-mesa"]) {
      expect(LocationId.safeParse(bad).success).toBe(false);
    }
  });

  it("requires a locationId for the catalog", () => {
    expect(CatalogQuery.safeParse({}).success).toBe(false);
  });

  it("rejects impossible slot dates", () => {
    expect(SlotsQuery.safeParse({ date: "2026-12-01" }).success).toBe(true);
    for (const bad of ["2026-13-01", "2026-02-30", "12/01/2026", "today"]) {
      expect(SlotsQuery.safeParse({ date: bad }).success).toBe(false);
    }
  });
});

describe("CatalogProduct", () => {
  const product = {
    id: "8f14e45f-ceea-467f-a0e6-3f1c2b7d9a10",
    plu: 101,
    name: "Whole Chicken",
    description: null,
    unit: "lb",
    priceCents: 349,
    regularPriceCents: null,
    specialEndsAt: null,
    minQty: 0.5,
    stepQty: 0.5,
    options: [],
    imageUrl: null,
  };

  it("accepts Ask for price as a null price", () => {
    expect(CatalogProduct.safeParse({ ...product, priceCents: null }).success).toBe(true);
  });

  it("allows half-pound quantities for lb products", () => {
    expect(CatalogProduct.safeParse(product).success).toBe(true);
  });

  it.each([
    ["pc", { minQty: 0.5, stepQty: 1 }],
    ["pc", { minQty: 1, stepQty: 0.5 }],
    ["pack", { minQty: 1.5, stepQty: 1 }],
  ])("rejects fractional quantities for %s products (%o)", (unit, qty) => {
    expect(CatalogProduct.safeParse({ ...product, unit, ...qty }).success).toBe(false);
  });

  it("accepts whole quantities for pc and pack products", () => {
    expect(CatalogProduct.safeParse({ ...product, unit: "pc", minQty: 1, stepQty: 1 }).success).toBe(true);
    expect(CatalogProduct.safeParse({ ...product, unit: "pack", minQty: 2, stepQty: 1 }).success).toBe(true);
  });

  it("rejects fractional cents", () => {
    expect(CatalogProduct.safeParse({ ...product, priceCents: 3.49 }).success).toBe(false);
  });
});
