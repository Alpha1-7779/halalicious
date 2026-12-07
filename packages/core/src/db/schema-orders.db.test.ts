// Database rules for the Steps 3-4 tables (migration 0004), against a real Postgres.
// Skipped without TEST_DATABASE_URL. Each test seeds inside a rolled-back transaction.

import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadSeedData } from "../seed/data";
import { seedDatabase } from "../seed/seed";
import type { Db, DbOrTx } from "./client";
import {
  customers,
  locationPrices,
  orderItems,
  orders,
  products,
  settings,
  staff,
  stockEntries,
  stockMovements,
} from "./schema";
import { openTestDb, TEST_DATABASE_URL, withRollback } from "./test-db";

const data = loadSeedData();
const at = new Date("2026-12-05T17:00:00Z");

/** The violated constraint name, from the pg error Drizzle wraps; savepoint keeps the outer tx usable. */
async function violated(tx: DbOrTx, write: (sp: DbOrTx) => Promise<unknown>): Promise<string | undefined> {
  try {
    await tx.transaction(async (sp) => {
      await write(sp);
    });
  } catch (err) {
    return (err as { cause?: { constraint?: string } }).cause?.constraint;
  }
  return undefined;
}

describe.skipIf(!TEST_DATABASE_URL)("Steps 3-4 schema rules (Postgres)", () => {
  let db: Db;
  let close: () => Promise<void>;

  beforeAll(async () => {
    ({ db, close } = await openTestDb());
  });
  afterAll(async () => {
    await close?.();
  });

  const seeded = (fn: (tx: DbOrTx, ids: { goat: string; pack: string }) => Promise<void>) =>
    withRollback(db, async (tx) => {
      await seedDatabase(tx, data, { at });
      const [goat] = await tx.select({ id: products.id }).from(products).where(eq(products.plu, 101));
      const [pack] = await tx.select({ id: products.id }).from(products).where(eq(products.unit, "pack")).limit(1);
      await fn(tx, { goat: goat!.id, pack: pack!.id });
    });

  const customer = { name: "Jane Example", phone: "+14805550101", email: "jane@example.com" };
  const baseOrder = (customerId: string | null, overrides: Partial<typeof orders.$inferInsert> = {}) => ({
    number: "26-0001",
    publicTokenHash: `hash-${Math.random()}`,
    customerId,
    locationId: "chandler",
    locationName: "Chandler / Gilbert Truck",
    locationAddress: "24038 S Val Vista Dr",
    requestedSlotAt: new Date("2026-12-12T17:30:00Z"),
    ...overrides,
  });

  it("seeds the 16 owner-setting defaults once", async () => {
    await seeded(async (tx) => {
      const [cancel] = await tx.select().from(settings).where(eq(settings.key, "customer_cancel"));
      expect(cancel?.value).toBe("call_only");
      const [week] = await tx.select().from(settings).where(eq(settings.key, "stock_week_start"));
      expect(week?.value).toBe("mon");
    });
  });

  it("accepts only E.164 phone numbers and lower-case emails for customers", async () => {
    await seeded(async (tx) => {
      expect(await violated(tx, (sp) => sp.insert(customers).values({ ...customer, phone: "480-555-0101" }))).toBe("customers_phone_e164");
      expect(await violated(tx, (sp) => sp.insert(customers).values({ ...customer, email: "Jane@Example.com" }))).toBe("customers_email_lowercase");
      await tx.insert(customers).values(customer);
      expect(await violated(tx, (sp) => sp.insert(customers).values({ ...customer, name: "Same phone" }))).toBe("customers_phone_unique");
    });
  });

  it("enforces the order number format, unique numbers and one order per idempotency key", async () => {
    await seeded(async (tx) => {
      const [c] = await tx.insert(customers).values(customer).returning({ id: customers.id });
      expect(await violated(tx, (sp) => sp.insert(orders).values(baseOrder(c!.id, { number: "1042" })))).toBe("orders_number_format");
      await tx.insert(orders).values(baseOrder(c!.id, { idempotencyKey: "checkout-abc" }));
      expect(await violated(tx, (sp) => sp.insert(orders).values(baseOrder(c!.id)))).toBe("orders_number_unique");
      expect(
        await violated(tx, (sp) => sp.insert(orders).values(baseOrder(c!.id, { number: "26-0002", idempotencyKey: "checkout-abc" }))),
      ).toBe("orders_idempotency_key_unique");
    });
  });

  it("requires a customer and a slot except for walk-in sales", async () => {
    await seeded(async (tx) => {
      expect(await violated(tx, (sp) => sp.insert(orders).values(baseOrder(null)))).toBe("orders_customer_unless_walk_in");
      const [c] = await tx.insert(customers).values(customer).returning({ id: customers.id });
      expect(
        await violated(tx, (sp) => sp.insert(orders).values(baseOrder(c!.id, { requestedSlotAt: null }))),
      ).toBe("orders_slot_unless_walk_in");
      await tx.insert(orders).values(baseOrder(null, { source: "walk_in", requestedSlotAt: null, status: "picked_up" }));
    });
  });

  it("keeps order lines positive and never estimates an Ask-for-price line", async () => {
    await seeded(async (tx, { goat }) => {
      const [c] = await tx.insert(customers).values(customer).returning({ id: customers.id });
      const [o] = await tx.insert(orders).values(baseOrder(c!.id)).returning({ id: orders.id });
      const line = { orderId: o!.id, productId: goat, nameSnapshot: "Whole Chicken", unit: "lb" as const };
      expect(await violated(tx, (sp) => sp.insert(orderItems).values({ ...line, qty: "0" }))).toBe("order_items_qty_positive");
      expect(
        await violated(tx, (sp) => sp.insert(orderItems).values({ ...line, qty: "1.50", unitPriceCents: null, lineEstCents: 500 })),
      ).toBe("order_items_estimate_needs_price");
      await tx.insert(orderItems).values({ ...line, qty: "1.50", unitPriceCents: 349, lineEstCents: 524 });
    });
  });

  it("does not let a customer with orders be deleted (orders are never cascaded away)", async () => {
    await seeded(async (tx) => {
      const [c] = await tx.insert(customers).values(customer).returning({ id: customers.id });
      await tx.insert(orders).values(baseOrder(c!.id));
      expect(await violated(tx, (sp) => sp.delete(customers).where(eq(customers.id, c!.id)))).toBe("orders_customer_id_customers_id_fk");
    });
  });

  it("allows one global stock pool and one pool per location per product per week", async () => {
    await seeded(async (tx, { goat }) => {
      const entry = { productId: goat, weekStart: "2026-12-07", count: "6", weightPerCountLb: "4.50" };
      await tx.insert(stockEntries).values({ ...entry, scope: "global" });
      expect(await violated(tx, (sp) => sp.insert(stockEntries).values({ ...entry, scope: "global" }))).toBe(
        "stock_entries_product_week_location",
      );
      await tx.insert(stockEntries).values({ ...entry, scope: "location", locationId: "mesa" });
      expect(
        await violated(tx, (sp) => sp.insert(stockEntries).values({ ...entry, scope: "location", locationId: "mesa" })),
      ).toBe("stock_entries_product_week_location");
      expect(await violated(tx, (sp) => sp.insert(stockEntries).values({ ...entry, scope: "location" }))).toBe(
        "stock_entries_scope_location",
      );
      expect(
        await violated(tx, (sp) => sp.insert(stockEntries).values({ ...entry, weekStart: "2026-12-14", scope: "global", locationId: "mesa" })),
      ).toBe("stock_entries_scope_location");
    });
  });

  it("keeps a location's special below its own price", async () => {
    await seeded(async (tx, { goat }) => {
      const row = { locationId: "mesa", productId: goat };
      expect(await violated(tx, (sp) => sp.insert(locationPrices).values({ ...row, priceCents: 399, specialPriceCents: 399 }))).toBe(
        "location_prices_special_below_price",
      );
      await tx.insert(locationPrices).values({ ...row, priceCents: 399, specialPriceCents: 349 });
    });
  });

  it("rejects NaN quantities and weights (Postgres sorts NaN above every number)", async () => {
    await seeded(async (tx, { goat }) => {
      const [c] = await tx.insert(customers).values(customer).returning({ id: customers.id });
      const [o] = await tx.insert(orders).values(baseOrder(c!.id)).returning({ id: orders.id });
      const line = { orderId: o!.id, productId: goat, nameSnapshot: "Whole Chicken", unit: "lb" as const };
      expect(await violated(tx, (sp) => sp.insert(orderItems).values({ ...line, qty: "NaN" }))).toBe("order_items_qty_positive");
      expect(
        await violated(tx, (sp) => sp.insert(orderItems).values({ ...line, qty: "1.00", actualWeightLb: "NaN" })),
      ).toBe("order_items_actual_weight_positive");

      const entry = { productId: goat, weekStart: "2026-12-07", scope: "global" as const };
      expect(await violated(tx, (sp) => sp.insert(stockEntries).values({ ...entry, count: "NaN" }))).toBe("stock_entries_count_nonneg");
      expect(
        await violated(tx, (sp) => sp.insert(stockEntries).values({ ...entry, count: "6", weightPerCountLb: "NaN" })),
      ).toBe("stock_entries_weight_positive");
      const [e] = await tx.insert(stockEntries).values({ ...entry, count: "6" }).returning({ id: stockEntries.id });
      expect(await violated(tx, (sp) => sp.insert(stockMovements).values({ entryId: e!.id, qty: "NaN", reason: "set" }))).toBe(
        "stock_movements_qty_not_nan",
      );
      expect(await violated(tx, (sp) => sp.update(products).set({ minQty: "NaN" }).where(eq(products.id, goat)))).toBe(
        "products_qty_not_nan",
      );
    });
  });

  it("indexes stock pools by location for the location foreign key", async () => {
    await seeded(async (tx) => {
      const rows = await tx.execute<{ indexdef: string }>(
        sql`select indexdef from pg_indexes where tablename = 'stock_entries' and indexname = 'stock_entries_location_id_idx'`,
      );
      expect(rows.rows[0]?.indexdef).toMatch(/\(location_id\)/);
    });
  });

  it("stores staff emails in lower case only", async () => {
    await seeded(async (tx) => {
      expect(
        await violated(tx, (sp) => sp.insert(staff).values({ name: "Owner Example", email: "Owner@Example.com", role: "owner" })),
      ).toBe("staff_email_lowercase");
      await tx.insert(staff).values({ name: "Owner Example", email: "owner@example.com", role: "owner" });
    });
  });
});
