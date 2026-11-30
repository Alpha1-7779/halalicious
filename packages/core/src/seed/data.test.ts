import { describe, expect, it } from "vitest";
import catalog from "../../seed/catalog.json";
import locations from "../../seed/locations.json";
import { loadSeedData, parseSeedData } from "./data";
import { quantityRules } from "./seed";

const clone = <T>(v: T): T => structuredClone(v);

describe("seed data", () => {
  it("the checked-in seed files are valid and complete", () => {
    const data = loadSeedData();
    expect(data.catalog.categories).toHaveLength(9);
    expect(data.catalog.products).toHaveLength(66);
    expect(data.catalog.optionGroups).toHaveLength(4);
    expect(data.locations.locations).toHaveLength(7);
  });

  it("rejects a product in an unknown category", () => {
    const bad = clone(catalog);
    bad.products[0]!.category = "seafood";
    expect(() => parseSeedData({ catalog: bad, locations })).toThrow(/unknown category "seafood"/);
  });

  it("rejects an unknown option group", () => {
    const bad = clone(catalog);
    bad.products[0]!.options = ["marinade"];
    expect(() => parseSeedData({ catalog: bad, locations })).toThrow(/unknown option group "marinade"/);
  });

  it("rejects a duplicate PLU", () => {
    const bad = clone(catalog);
    bad.products[1]!.plu = bad.products[0]!.plu;
    expect(() => parseSeedData({ catalog: bad, locations })).toThrow(/duplicate PLU/);
  });

  it("rejects a special that is not below the regular price", () => {
    const bad = clone(catalog);
    bad.products[0]!.specialPriceCents = bad.products[0]!.priceCents;
    expect(() => parseSeedData({ catalog: bad, locations })).toThrow(/special price must be below/);
  });

  it("rejects fractional cents", () => {
    const bad = clone(catalog);
    bad.products[0]!.priceCents = 3.49;
    expect(() => parseSeedData({ catalog: bad, locations })).toThrow();
  });

  it("rejects a slot length the database would refuse", () => {
    const bad = clone(locations);
    bad.locations[0]!.pickup.slotMinutes = 20;
    expect(() => parseSeedData({ catalog, locations: bad })).toThrow();
  });

  it("rejects a day that opens after it closes", () => {
    const bad = clone(locations);
    bad.locations[0]!.pickup.hours.mon.from = "19:00";
    bad.locations[0]!.pickup.hours.mon.to = "10:00";
    expect(() => parseSeedData({ catalog, locations: bad })).toThrow(/mon opens at or after it closes/);
  });
});

describe("quantityRules", () => {
  it("sells by the pound in half-pound steps", () => {
    expect(quantityRules("lb")).toEqual({ minQty: "0.50", stepQty: "0.50" });
  });

  it("sells pieces and packs in whole units", () => {
    expect(quantityRules("pc")).toEqual({ minQty: "1.00", stepQty: "1.00" });
    expect(quantityRules("pack")).toEqual({ minQty: "1.00", stepQty: "1.00" });
  });
});
