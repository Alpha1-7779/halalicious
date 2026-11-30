import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../db/client";
import { locationPickupRules, locations, products } from "../db/schema";
import { openTestDb, TEST_DATABASE_URL, withRollback } from "../db/test-db";
import { loadSeedData } from "./data";
import { seedDatabase } from "./seed";

/** Drizzle wraps the pg error; the violated constraint is on `cause.constraint`. */
async function violatedConstraint(query: Promise<unknown>): Promise<string | undefined> {
  try {
    await query;
  } catch (err) {
    return (err as { cause?: { constraint?: string } }).cause?.constraint;
  }
  throw new Error("expected the query to fail");
}

describe.skipIf(!TEST_DATABASE_URL)("seedDatabase (Postgres)", () => {
  let db: Db;
  let close: () => Promise<void>;
  const data = loadSeedData();

  beforeAll(async () => {
    ({ db, close } = await openTestDb());
  });
  afterAll(async () => {
    await close?.();
  });

  it("seeding twice gives the same counts and no duplicates", async () => {
    await withRollback(db, async (tx) => {
      const first = await seedDatabase(tx, data);
      const second = await seedDatabase(tx, data);
      expect(first).toEqual({
        categories: 9,
        optionGroups: 4,
        products: 66,
        productOptionGroups: first.productOptionGroups,
        locations: 7,
        pickupRules: 7,
        closedDates: 0,
        locationProducts: 66 * 7,
      });
      expect(first.productOptionGroups).toBeGreaterThan(0);
      expect(second).toEqual(first);
    });
  });

  it("stores Ask for price as a null price and lb quantities in half pounds", async () => {
    await withRollback(db, async (tx) => {
      await seedDatabase(tx, data);
      const askForPrice = await tx.$count(products, sql`${products.priceCents} is null`);
      expect(askForPrice).toBe(23);
      const [chicken] = await tx.select().from(products).where(eq(products.plu, 101));
      expect(chicken).toMatchObject({ unit: "lb", priceCents: 349, minQty: "0.50", stepQty: "0.50" });
    });
  });

  it("re-running restores seeded values after they were changed", async () => {
    await withRollback(db, async (tx) => {
      await seedDatabase(tx, data);
      await tx.update(products).set({ name: "Changed" }).where(eq(products.plu, 101));
      await seedDatabase(tx, data);
      const [chicken] = await tx.select({ name: products.name }).from(products).where(eq(products.plu, 101));
      expect(chicken?.name).toBe("Whole Chicken");
    });
  });

  it("maps seed locations to visible, sorted rows with pickup rules", async () => {
    await withRollback(db, async (tx) => {
      await seedDatabase(tx, data);
      const [mesa] = await tx.select().from(locations).where(eq(locations.id, "mesa"));
      expect(mesa).toMatchObject({ kind: "storefront", hidden: false, confirmed: true, sort: 10 });
      const [rules] = await tx.select().from(locationPickupRules).where(eq(locationPickupRules.locationId, "mesa"));
      expect(rules).toMatchObject({ slotMinutes: 30, leadMinutes: 120, daysAhead: 7, maxPerSlot: 0 });
      expect(rules?.weeklyHours.mon).toEqual({ open: true, from: "10:00", to: "19:00" });
    });
  });

  it("the database rejects a special that is not below the regular price", async () => {
    await withRollback(db, async (tx) => {
      await seedDatabase(tx, data);
      expect(
        await violatedConstraint(tx.execute(sql`update products set special_price_cents = price_cents where plu = 101`)),
      ).toBe("products_special_below_price");
    });
  });

  it("the database rejects a special on an Ask for price product", async () => {
    await withRollback(db, async (tx) => {
      await seedDatabase(tx, data);
      expect(
        await violatedConstraint(tx.execute(sql`update products set special_price_cents = 100 where price_cents is null`)),
      ).toBe("products_special_below_price");
    });
  });

  it("the database rejects a slot length other than 15, 30 or 60 minutes", async () => {
    await withRollback(db, async (tx) => {
      await seedDatabase(tx, data);
      expect(
        await violatedConstraint(
          tx.execute(sql`update location_pickup_rules set slot_minutes = 20 where location_id = 'mesa'`),
        ),
      ).toBe("pickup_rules_slot_minutes");
    });
  });
});
