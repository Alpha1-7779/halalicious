// Catalog and location services against a real, seeded Postgres (skipped without TEST_DATABASE_URL).

import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db, DbOrTx } from "../db/client";
import { categories, locationClosedDates, locationProducts, locations, pickupWindows, products, settings } from "../db/schema";
import { openTestDb, TEST_DATABASE_URL, withRollback } from "../db/test-db";
import { loadSeedData } from "../seed/data";
import { seedDatabase } from "../seed/seed";
import { getCatalog, getSpecials } from "./catalog";
import { LocationNotFoundError } from "./errors";
import { getLocation, getLocationSlots, getPickupDays, listLocations } from "./locations";
import { getSiteInfo } from "./site";

// Saturday 2026-12-05, 14:10 Phoenix (UTC−7).
const now = new Date("2026-12-05T21:10:00Z");
const data = loadSeedData();

describe.skipIf(!TEST_DATABASE_URL)("catalog and location services (Postgres)", () => {
  let db: Db;
  let close: () => Promise<void>;

  beforeAll(async () => {
    ({ db, close } = await openTestDb());
  });
  afterAll(async () => {
    await close?.();
  });

  /** Seeds inside a rolled-back transaction and hands the transaction to the test. */
  const seeded = (fn: (tx: DbOrTx) => Promise<void>) =>
    withRollback(db, async (tx) => {
      // Sample windows start from the same day as the test clock.
      await seedDatabase(tx, data, { at: now });
      await fn(tx);
    });

  describe("catalog", () => {
    it("lists every seeded product at Mesa, grouped by category in sort order", async () => {
      await seeded(async (tx) => {
        const catalog = await getCatalog("mesa", { db: tx, now });
        expect(catalog.map((c) => c.slug)).toEqual(data.catalog.categories.map((c) => c.slug));
        expect(catalog.flatMap((c) => c.products)).toHaveLength(66);
      });
    });

    it("returns Ask for price products with a null price", async () => {
      await seeded(async (tx) => {
        const all = (await getCatalog("mesa", { db: tx, now })).flatMap((c) => c.products);
        expect(all.filter((p) => p.priceCents === null)).toHaveLength(23);
      });
    });

    it("returns quantities as numbers and the product's option groups", async () => {
      await seeded(async (tx) => {
        const chicken = (await getCatalog("mesa", { db: tx, now }))[0]!.products.find((p) => p.plu === 101)!;
        expect(chicken).toMatchObject({ unit: "lb", priceCents: 349, minQty: 0.5, stepQty: 0.5 });
        expect(chicken.options.map((o) => o.id).sort()).toEqual(["bone", "cut", "skin"]);
        expect(chicken.options.find((o) => o.id === "cut")?.choices).toContain("Curry cut (small)");
      });
    });

    it("hides inactive products and products switched off at the location", async () => {
      await seeded(async (tx) => {
        await tx.update(products).set({ active: false }).where(eq(products.plu, 101));
        const [p102] = await tx.select({ id: products.id }).from(products).where(eq(products.plu, 102));
        await tx
          .update(locationProducts)
          .set({ active: false })
          .where(and(eq(locationProducts.locationId, "mesa"), eq(locationProducts.productId, p102!.id)));

        const plus = (await getCatalog("mesa", { db: tx, now })).flatMap((c) => c.products.map((p) => p.plu));
        expect(plus).not.toContain(101);
        expect(plus).not.toContain(102);
        // Still sold at another stop.
        const chandler = (await getCatalog("chandler", { db: tx, now })).flatMap((c) => c.products.map((p) => p.plu));
        expect(chandler).toContain(102);
      });
    });

    it("lists the seeded specials with the regular price for the strike-through", async () => {
      await seeded(async (tx) => {
        const specials = await getSpecials("mesa", { db: tx, now });
        expect(specials.map((p) => p.plu)).toEqual([105, 401, 607]);
        expect(specials[0]).toMatchObject({ priceCents: 499, regularPriceCents: 549 });
      });
    });

    it("drops a special once it has ended and shows the regular price", async () => {
      await seeded(async (tx) => {
        await tx.update(products).set({ specialEndsAt: new Date(now.getTime() - 1) }).where(eq(products.plu, 105));
        expect((await getSpecials("mesa", { db: tx, now })).map((p) => p.plu)).toEqual([401, 607]);
        const p105 = (await getCatalog("mesa", { db: tx, now })).flatMap((c) => c.products).find((p) => p.plu === 105);
        expect(p105).toMatchObject({ priceCents: 549, regularPriceCents: null });
      });
    });

    it("the database keeps pc and pack quantities whole, and every catalog quantity follows its unit", async () => {
      await seeded(async (tx) => {
        const all = (await getCatalog("mesa", { db: tx, now })).flatMap((c) => c.products);
        for (const p of all.filter((p) => p.unit !== "lb")) {
          expect(Number.isInteger(p.minQty) && Number.isInteger(p.stepQty)).toBe(true);
        }
        for (const [column, value] of [["min_qty", "1.5"], ["step_qty", "0.5"]] as const) {
          let constraint: string | undefined;
          try {
            await tx.transaction((sp) =>
              sp.execute(sql`update products set ${sql.raw(column)} = ${value} where unit in ('pc', 'pack')`),
            );
          } catch (err) {
            constraint = (err as { cause?: { constraint?: string } }).cause?.constraint;
          }
          expect(constraint).toBe("products_whole_units");
        }
        // Half pounds stay allowed for lb.
        await tx.execute(sql`update products set step_qty = 0.5 where unit = 'lb'`);
      });
    });

    it("refuses hidden, deleted and unknown locations", async () => {
      await seeded(async (tx) => {
        await tx.update(locations).set({ hidden: true }).where(eq(locations.id, "tempe"));
        await tx.update(locations).set({ deletedAt: sql`now()` }).where(eq(locations.id, "tucson"));
        for (const id of ["tempe", "tucson", "nowhere"]) {
          await expect(getCatalog(id, { db: tx, now })).rejects.toBeInstanceOf(LocationNotFoundError);
          await expect(getSpecials(id, { db: tx, now })).rejects.toBeInstanceOf(LocationNotFoundError);
        }
      });
    });
  });

  describe("locations", () => {
    it("lists visible locations in seed order with today's hours", async () => {
      await seeded(async (tx) => {
        await tx.update(locations).set({ hidden: true }).where(eq(locations.id, "tempe"));
        await tx.update(locations).set({ deletedAt: sql`now()` }).where(eq(locations.id, "tucson"));
        const list = await listLocations({ db: tx, now });
        expect(list.map((l) => l.id)).toEqual(["mesa", "chandler", "peoria", "scottsdale", "queen-creek"]);
        expect(list[0]).toMatchObject({ kind: "storefront", todayHours: { from: "10:00", to: "19:00" } });
        expect(list[0]?.nextOpenDay).toEqual({ date: "2026-12-05", from: "10:00", to: "19:00" });
        expect(list.find((l) => l.id === "queen-creek")?.confirmed).toBe(false);
      });
    });

    it("flags only locations carrying an active catalog special", async () => {
      await seeded(async (tx) => {
        await tx.update(products).set({ specialPriceCents: null, specialStartsAt: null, specialEndsAt: null });
        const [special] = await tx.update(products)
          .set({ specialPriceCents: 499, specialStartsAt: now, specialEndsAt: new Date(now.getTime() + 60_000) })
          .where(eq(products.plu, 105))
          .returning({ id: products.id, categoryId: products.categoryId });
        await tx.update(locationProducts)
          .set({ active: false })
          .where(and(eq(locationProducts.locationId, "chandler"), eq(locationProducts.productId, special!.id)));

        const opts = { db: tx, now };
        const list = await listLocations(opts);
        expect(list.find((loc) => loc.id === "mesa")?.hasSpecials).toBe(true);
        expect(list.find((loc) => loc.id === "chandler")?.hasSpecials).toBe(false);
        expect((await getLocation("mesa", opts)).hasSpecials).toBe(true);

        const after = await listLocations({ db: tx, now: new Date(now.getTime() + 60_000) });
        expect(after.every((loc) => !loc.hasSpecials)).toBe(true);

        await tx.update(categories).set({ active: false }).where(eq(categories.id, special!.categoryId));
        expect((await listLocations(opts)).every((loc) => !loc.hasSpecials)).toBe(true);
      });
    });

    it("returns one location with weekly hours and closed dates in its window", async () => {
      await seeded(async (tx) => {
        await tx.insert(locationClosedDates).values([
          { locationId: "mesa", date: "2026-12-25", reason: "Christmas" }, // beyond 7 days ahead
          { locationId: "mesa", date: "2026-12-08", reason: "Inventory" },
          { locationId: "mesa", date: "2026-12-01", reason: "Past" },
        ]);
        const mesa = await getLocation("mesa", { db: tx, now });
        expect(mesa.weeklyHours.sun).toEqual({ open: true, from: "10:00", to: "19:00" });
        expect(mesa).toMatchObject({ slotMinutes: 30, daysAhead: 7 });
        expect(mesa.closedDates).toEqual([{ date: "2026-12-08", reason: "Inventory" }]);
      });
    });

    it("refuses a hidden location", async () => {
      await seeded(async (tx) => {
        await tx.update(locations).set({ hidden: true }).where(eq(locations.id, "tempe"));
        await expect(getLocation("tempe", { db: tx, now })).rejects.toBeInstanceOf(LocationNotFoundError);
        await expect(getLocationSlots("tempe", "2026-12-05", { db: tx, now })).rejects.toBeInstanceOf(
          LocationNotFoundError,
        );
      });
    });

    it("at 14:10 Arizona time Mesa's first slot today is 4:30 PM and the last 6:30 PM", async () => {
      await seeded(async (tx) => {
        const slots = await getLocationSlots("mesa", "2026-12-05", { db: tx, now });
        expect(slots[0]).toEqual({ startsAt: "2026-12-05T23:30:00.000Z", label: "4:30 PM" });
        expect(slots.at(-1)).toEqual({ startsAt: "2026-12-06T01:30:00.000Z", label: "6:30 PM" });
        expect(slots).toHaveLength(5);
      });
    });

    it("has no slots on a closed date", async () => {
      await seeded(async (tx) => {
        await tx.insert(locationClosedDates).values({ locationId: "mesa", date: "2026-12-07", reason: null });
        expect(await getLocationSlots("mesa", "2026-12-07", { db: tx, now })).toEqual([]);
        expect((await getLocationSlots("mesa", "2026-12-06", { db: tx, now })).length).toBeGreaterThan(0);
      });
    });

    it("has no slots on a truck's closed weekday", async () => {
      await seeded(async (tx) => {
        expect(await getLocationSlots("chandler", "2026-12-07", { db: tx, now })).toEqual([]); // Monday
      });
    });
  });

  describe("owner-published pickup windows (ADR-0002)", () => {
    /** Replace Chandler's sample windows with what the owner published. */
    const publishChandler = async (tx: DbOrTx, rows: { date: string; startsAt: string; endsAt: string }[]) => {
      await tx.delete(pickupWindows).where(eq(pickupWindows.locationId, "chandler"));
      if (rows.length) await tx.insert(pickupWindows).values(rows.map((r) => ({ locationId: "chandler", ...r })));
    };
    // Friday 2026-12-04, 09:00 Arizona.
    const friday = new Date("2026-12-04T16:00:00Z");

    it("offers only the published day: Sat Dec 5 available with 30-minute slots, Sun Dec 6 not available", async () => {
      await seeded(async (tx) => {
        await publishChandler(tx, [{ date: "2026-12-05", startsAt: "10:00", endsAt: "16:00" }]);
        const days = await getPickupDays("chandler", { db: tx, now: friday });
        expect(days.find((d) => d.date === "2026-12-05")).toEqual({
          date: "2026-12-05",
          label: "Sat, Dec 5",
          available: true,
          windows: [{ from: "10:00", to: "16:00" }],
        });
        expect(days.find((d) => d.date === "2026-12-06")).toMatchObject({ available: false, windows: [] });

        const slots = await getLocationSlots("chandler", "2026-12-05", { db: tx, now: friday });
        expect(slots).toHaveLength(12);
        expect(slots[0]).toEqual({ startsAt: "2026-12-05T17:00:00.000Z", label: "10:00 AM" });
        expect(await getLocationSlots("chandler", "2026-12-06", { db: tx, now: friday })).toEqual([]);
      });
    });

    it("reports the next published pickup in the location list, and null when nothing is published", async () => {
      await seeded(async (tx) => {
        await publishChandler(tx, [{ date: "2026-12-06", startsAt: "11:00", endsAt: "13:00" }]);
        let chandler = (await listLocations({ db: tx, now: friday })).find((l) => l.id === "chandler");
        expect(chandler?.nextPickup).toEqual({
          date: "2026-12-06",
          from: "11:00",
          to: "13:00",
          startsAt: "2026-12-06T18:00:00.000Z",
          label: "11:00 AM",
        });
        expect(chandler?.nextOpenDay).toEqual({ date: "2026-12-06", from: "11:00", to: "13:00" });

        await publishChandler(tx, []);
        chandler = (await listLocations({ db: tx, now: friday })).find((l) => l.id === "chandler");
        expect(chandler).toMatchObject({ nextPickup: null, nextOpenDay: null, todayHours: null });
      });
    });

    it("on a day the owner published, sample windows no longer count (TC-B3-15)", async () => {
      await seeded(async (tx) => {
        // Samples stay seeded (Sat Dec 5 10:00-16:00); the owner narrows that Saturday to 12:00-14:00.
        await tx.insert(pickupWindows).values({ locationId: "chandler", date: "2026-12-05", startsAt: "12:00", endsAt: "14:00" });

        const slots = await getLocationSlots("chandler", "2026-12-05", { db: tx, now: friday });
        expect(slots.map((s) => s.label)).toEqual(["12:00 PM", "12:30 PM", "1:00 PM", "1:30 PM"]);
        const saturday = (await getPickupDays("chandler", { db: tx, now: friday })).find((d) => d.date === "2026-12-05");
        expect(saturday?.windows).toEqual([{ from: "12:00", to: "14:00" }]);
        // Days the owner did not touch keep their samples.
        expect((await getLocationSlots("chandler", "2026-12-06", { db: tx, now: friday })).length).toBe(12);
      });
    });

    it("a closed date wins over a published window", async () => {
      await seeded(async (tx) => {
        await publishChandler(tx, [{ date: "2026-12-05", startsAt: "10:00", endsAt: "16:00" }]);
        await tx.insert(locationClosedDates).values({ locationId: "chandler", date: "2026-12-05", reason: null });
        expect(await getLocationSlots("chandler", "2026-12-05", { db: tx, now: friday })).toEqual([]);
        expect((await getPickupDays("chandler", { db: tx, now: friday }))[1]).toMatchObject({ available: false, windows: [] });
      });
    });

    it("refuses pickup days for a hidden location", async () => {
      await seeded(async (tx) => {
        await tx.update(locations).set({ hidden: true }).where(eq(locations.id, "tempe"));
        await expect(getPickupDays("tempe", { db: tx, now })).rejects.toBeInstanceOf(LocationNotFoundError);
      });
    });
  });

  describe("site info", () => {
    const env = { BUSINESS_PHONE: "+14805550101", BUSINESS_WHATSAPP: "+14805550100" };

    it("returns the seeded Qurbani sale, no announcement, and contacts from the environment", async () => {
      await seeded(async (tx) => {
        const site = await getSiteInfo({ db: tx, env });
        expect(site.seasonalSale).toMatchObject({ navLabel: "Qurbani", name: "Qurbani pre-orders are open" });
        expect(site.seasonalSale?.items).toHaveLength(3);
        expect(site.announcement).toBeNull();
        expect(site.contact).toEqual({
          phoneTel: "+14805550101",
          phoneDisplay: "(480) 555-0101",
          whatsappUrl: "https://wa.me/14805550100",
        });
      });
    });

    it("hides the sale when the owner switches it off, and shows an announcement when set", async () => {
      await seeded(async (tx) => {
        const [sale] = await tx.select().from(settings).where(eq(settings.key, "seasonal_sale"));
        await tx.update(settings).set({ value: { ...(sale!.value as object), on: false } }).where(eq(settings.key, "seasonal_sale"));
        await tx.update(settings).set({ value: "Closed Friday for Eid" }).where(eq(settings.key, "announcement"));
        const site = await getSiteInfo({ db: tx, env });
        expect(site.seasonalSale).toBeNull();
        expect(site.announcement).toBe("Closed Friday for Eid");
      });
    });

    it("treats an invalid sale setting as off, and bad or missing numbers as not configured", async () => {
      await seeded(async (tx) => {
        await tx.update(settings).set({ value: { on: true, name: "" } }).where(eq(settings.key, "seasonal_sale"));
        const site = await getSiteInfo({ db: tx, env: { BUSINESS_PHONE: "480-555-0101" } });
        expect(site.seasonalSale).toBeNull();
        expect(site.contact).toEqual({ phoneTel: null, phoneDisplay: null, whatsappUrl: null });
      });
    });
  });
});
