import { describe, expect, it } from "vitest";
import catalog from "../../seed/catalog.json";
import locations from "../../seed/locations.json";
import preorder from "../../seed/preorder.json";
import { loadSeedData, parseSeedData } from "./data";
import { sampleWindows } from "./seed";

const data = loadSeedData();
const byId = (id: string) => data.locations.locations.filter((l) => l.id === id);

describe("sampleWindows", () => {
  it("projects the storefront's daily hours onto today and the next 7 days", () => {
    const mesa = sampleWindows(byId("mesa"), "2026-12-05");
    expect(mesa.map((w) => w.date)).toEqual([
      "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08",
      "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12",
    ]);
    expect(mesa[0]).toEqual({ locationId: "mesa", date: "2026-12-05", startsAt: "10:00", endsAt: "19:00" });
  });

  it("gives trucks only their open weekdays (Saturday and Sunday)", () => {
    expect(sampleWindows(byId("chandler"), "2026-12-07").map((w) => w.date)).toEqual(["2026-12-12", "2026-12-13"]);
  });

  it("skips closed dates", () => {
    const [mesa] = structuredClone(byId("mesa"));
    mesa!.pickup.closedDates = ["2026-12-06"];
    expect(sampleWindows([mesa!], "2026-12-05").map((w) => w.date)).not.toContain("2026-12-06");
  });
});

describe("seasonal sale seed", () => {
  it("loads the Qurbani sale with weights to be confirmed", () => {
    expect(data.site?.seasonalSale).toMatchObject({ on: true, navLabel: "Qurbani" });
    expect(data.site?.seasonalSale.items.every((i) => i.minLb === null && i.maxLb === null)).toBe(true);
  });

  it("rejects an item whose minimum weight is above its maximum", () => {
    const bad = structuredClone(preorder);
    Object.assign(bad.seasonalSale.items[0]!, { minLb: 50, maxLb: 30 });
    expect(() => parseSeedData({ catalog, locations, site: bad })).toThrow();
  });

  it("rejects a fractional price per lb", () => {
    const bad = structuredClone(preorder);
    Object.assign(bad.seasonalSale.items[0]!, { pricePerLbCents: 9.99 });
    expect(() => parseSeedData({ catalog, locations, site: bad })).toThrow();
  });
});
