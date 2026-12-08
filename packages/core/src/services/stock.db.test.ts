// Stock ledger against a real Postgres (spec Rules 12-13). Skipped without TEST_DATABASE_URL.

import { eq, inArray, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db, DbOrTx } from "../db/client";
import {
  categories,
  customers,
  locations,
  orderItems,
  orders,
  products,
  stockEntries,
  stockMovements,
} from "../db/schema";
import { openTestDb, TEST_DATABASE_URL, withCommittedFixtures, withRollback } from "../db/test-db";
import { OutOfStockError } from "./errors";
import { availableHundredths, deductHeld, holdLine, releaseLines, stockWeekStart } from "./stock";

const settings = { stock_week_start: "mon", sell_through_pct: 90, untracked_products: "available" } as const;
const slotDate = "2026-12-12"; // a Saturday; its Monday week starts 2026-12-07
const week = "2026-12-07";

describe("stockWeekStart", () => {
  it("finds the first day of the stock week in Arizona dates", () => {
    expect(stockWeekStart("2026-12-12", "mon")).toBe("2026-12-07");
    expect(stockWeekStart("2026-12-07", "mon")).toBe("2026-12-07");
    expect(stockWeekStart("2026-12-06", "mon")).toBe("2026-11-30");
    expect(stockWeekStart("2026-12-12", "sat")).toBe("2026-12-12");
    expect(stockWeekStart("2026-12-12", "sun")).toBe("2026-12-06");
  });
});

/** Fixture rows with a unique suffix, so committed rows from the concurrency test never clash. */
async function fixture(tx: DbOrTx, tag: string, unit: "lb" | "pc" = "lb") {
  const locationId = `stock-${tag}`;
  await tx.insert(locations).values({ id: locationId, kind: "truck", name: `Stock ${tag}`, address: "1 Example St", city: "Mesa", state: "AZ", zip: "85201" });
  const [category] = await tx.insert(categories).values({ slug: `stock-${tag}`, name: "Stock test" }).returning();
  const plu = 900000 + Math.floor(Math.random() * 99999);
  const [product] = await tx
    .insert(products)
    .values({ plu, categoryId: category!.id, name: `Goat ${tag}`, unit, priceCents: 1299, minQty: unit === "lb" ? "0.5" : "1", stepQty: unit === "lb" ? "0.5" : "1" })
    .returning();
  const [customer] = await tx.insert(customers).values({ name: "Jane Example", phone: `+1480555${String(plu).slice(-4)}` }).returning();
  let n = 0;
  /** A pending order with one line, so movements can point at a real order item. */
  const orderLine = async (qty: string) => {
    n += 1;
    const [order] = await tx
      .insert(orders)
      .values({
        number: `26-${String(plu).slice(-4)}${n}`,
        publicTokenHash: `stock-${tag}-${n}`,
        customerId: customer!.id,
        locationId,
        locationName: `Stock ${tag}`,
        locationAddress: "1 Example St",
        requestedSlotAt: new Date("2026-12-12T17:30:00Z"),
      })
      .returning();
    const [item] = await tx
      .insert(orderItems)
      .values({ orderId: order!.id, productId: product!.id, nameSnapshot: product!.name, unit, qty, unitPriceCents: 1299 })
      .returning();
    return item!.id;
  };
  const pool = async (opts: { locationId?: string | null; supply: string; soldOut?: boolean }) => {
    const [entry] = await tx
      .insert(stockEntries)
      .values({
        productId: product!.id,
        weekStart: week,
        scope: opts.locationId ? "location" : "global",
        locationId: opts.locationId ?? null,
        count: opts.supply,
        soldOut: opts.soldOut ?? false,
      })
      .returning();
    await tx.insert(stockMovements).values({ entryId: entry!.id, qty: opts.supply, reason: "set" });
    return entry!;
  };
  const req = (qty: number, orderItemId: string) => ({ productId: product!.id, unit, locationId, slotDate, qty, orderItemId });
  return { locationId, product: product!, orderLine, pool, req };
}

describe.skipIf(!TEST_DATABASE_URL)("stock ledger (Postgres)", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(async () => {
    ({ db, close } = await openTestDb());
  });
  afterAll(async () => {
    await close?.();
  });

  it("holds, deducts on confirm and releases on cancel, leaving the pool whole", async () => {
    await withRollback(db, async (tx) => {
      const f = await fixture(tx, "life");
      const entry = await f.pool({ supply: "10" }); // 10 lb, 90 % sellable = 9 lb
      expect(await availableHundredths(tx, entry, "lb", 90)).toBe(900);

      const line = await f.orderLine("1.5");
      expect(await holdLine(tx, f.req(1.5, line), settings)).toBe(entry.id);
      expect(await availableHundredths(tx, entry, "lb", 90)).toBe(750);

      await deductHeld(tx, [line]);
      await deductHeld(tx, [line]); // twice: no change
      expect(await availableHundredths(tx, entry, "lb", 90)).toBe(750);

      await releaseLines(tx, [line]);
      await releaseLines(tx, [line]); // twice: no change
      expect(await availableHundredths(tx, entry, "lb", 90)).toBe(900);
    });
  });

  it("releases a pending hold (decline, expiry, unavailable line)", async () => {
    await withRollback(db, async (tx) => {
      const f = await fixture(tx, "pend", "pc");
      const entry = await f.pool({ supply: "3" }); // pieces: no sell-through
      const line = await f.orderLine("2");
      await holdLine(tx, f.req(2, line), settings);
      expect(await availableHundredths(tx, entry, "pc", 90)).toBe(100);
      await releaseLines(tx, [line]);
      expect(await availableHundredths(tx, entry, "pc", 90)).toBe(300);
    });
  });

  it("rejects more than is left, with sell-through applied to per-lb stock", async () => {
    await withRollback(db, async (tx) => {
      const f = await fixture(tx, "short");
      await f.pool({ supply: "2" }); // 1.8 lb sellable
      await expect(holdLine(tx, f.req(2, await f.orderLine("2")), settings)).rejects.toBeInstanceOf(OutOfStockError);
      await expect(holdLine(tx, f.req(1.5, await f.orderLine("1.5")), settings)).resolves.toBeTruthy();
    });
  });

  it("treats Sold out as zero whatever the count", async () => {
    await withRollback(db, async (tx) => {
      const f = await fixture(tx, "sold");
      await f.pool({ supply: "40", soldOut: true });
      await expect(holdLine(tx, f.req(0.5, await f.orderLine("0.5")), settings)).rejects.toBeInstanceOf(OutOfStockError);
    });
  });

  it("uses the location pool before the global pool", async () => {
    await withRollback(db, async (tx) => {
      const f = await fixture(tx, "scope");
      const global = await f.pool({ supply: "50" });
      const local = await f.pool({ locationId: f.locationId, supply: "5" });
      expect(await holdLine(tx, f.req(1, await f.orderLine("1")), settings)).toBe(local.id);
      expect(global.id).not.toBe(local.id);
    });
  });

  it("sells an untracked product freely or refuses it, per untracked_products", async () => {
    await withRollback(db, async (tx) => {
      const f = await fixture(tx, "untracked");
      expect(await holdLine(tx, f.req(1, await f.orderLine("1")), settings)).toBeNull();
      await expect(
        holdLine(tx, f.req(1, await f.orderLine("1")), { ...settings, untracked_products: "unavailable" }),
      ).rejects.toBeInstanceOf(OutOfStockError);
    });
  });

  /** Commits a fixture (two transactions must see it), runs `fn`, then deletes every row it made. */
  const committed = (supply: string, fn: (f: Awaited<ReturnType<typeof fixture>>, entryId: string) => Promise<void>) =>
    withCommittedFixtures(async () => {
      const tag = `race${Date.now()}${Math.floor(Math.random() * 1000)}`;
      let f!: Awaited<ReturnType<typeof fixture>>;
      let entryId = "";
      await db.transaction(async (tx) => {
        f = await fixture(tx, tag);
        entryId = (await f.pool({ supply })).id;
      });
      try {
        await fn(f, entryId);
      } finally {
        const entryIds = (await db.select({ id: stockEntries.id }).from(stockEntries).where(eq(stockEntries.productId, f.product.id))).map((e) => e.id);
        await db.delete(stockMovements).where(inArray(stockMovements.entryId, entryIds));
        await db.delete(stockEntries).where(eq(stockEntries.productId, f.product.id));
        await db.delete(orders).where(eq(orders.locationId, f.locationId));
        await db.delete(customers).where(like(customers.phone, `+1480555${String(f.product.plu).slice(-4)}`));
        await db.delete(products).where(eq(products.id, f.product.id));
        await db.delete(categories).where(eq(categories.slug, `stock-${tag}`));
        await db.delete(locations).where(eq(locations.id, f.locationId));
      }
    });

  const availableNow = async (entryId: string) => {
    const [entry] = await db.select().from(stockEntries).where(eq(stockEntries.id, entryId));
    return availableHundredths(db, entry!, "lb", 90);
  };

  it("lets exactly one of two concurrent orders take the last pound", () =>
    committed("1.2", async (f) => {
      // 1.08 lb sellable: room for one 1 lb hold.
      const lines = await db.transaction(async (tx) => [await f.orderLine("1"), await f.orderLine("1")]);
      const results = await Promise.allSettled(
        lines.map((line) => db.transaction((tx) => holdLine(tx, f.req(1, line), settings))),
      );
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
      expect(failed.reason).toBeInstanceOf(OutOfStockError);
    }));

  it("gives a hold back once when two transactions release it at the same time", () =>
    committed("10", async (f, entryId) => {
      const line = await db.transaction(async (tx) => {
        const id = await f.orderLine("1.5");
        await holdLine(tx, f.req(1.5, id), settings);
        return id;
      });
      expect(await availableNow(entryId)).toBe(750);
      await Promise.all([1, 2].map(() => db.transaction((tx) => releaseLines(tx, [line]))));
      expect(await availableNow(entryId)).toBe(900); // not 1050
    }));

  it("deducts a hold once when two confirms run at the same time", () =>
    committed("10", async (f, entryId) => {
      const line = await db.transaction(async (tx) => {
        const id = await f.orderLine("1.5");
        await holdLine(tx, f.req(1.5, id), settings);
        return id;
      });
      await Promise.all([1, 2].map(() => db.transaction((tx) => deductHeld(tx, [line]))));
      expect(await availableNow(entryId)).toBe(750);
      await db.transaction((tx) => releaseLines(tx, [line]));
      expect(await availableNow(entryId)).toBe(900);
    }));
});
