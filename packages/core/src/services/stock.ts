// Stock ledger (spec Rules 12-13, golden rule 9). Each weekly `stock_entries` row is a pool; every change is a
// signed `stock_movements` row, and what is left is computed from them, never stored.
//
// Units: movements are in the product's sell unit (lb for per-lb items, pieces or packs otherwise). Supply
// movements (set, adjust, transfer, waste, actual_weight) say how much exists; demand movements (hold,
// release, deduct, override) say what orders took. Per-lb supply sells only `sell_through_pct` of its weight.
//
// Order life: create -> hold (negative); confirm -> release the hold and deduct the same amount (net unchanged);
// decline, expiry, cancel or an unavailable line -> release whatever the line still takes.

import { addDays, type IsoDate, type OwnerSettings, type Unit, type Weekday } from "@halalicious/contracts";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { DbOrTx } from "../db/client";
import { stockEntries, stockMovements } from "../db/schema";
import { OutOfStockError } from "./errors";

const WEEKDAY_INDEX: Record<Weekday, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

/** First day (Arizona date) of the stock week that contains `date`. */
export function stockWeekStart(date: IsoDate, weekStart: Weekday): IsoDate {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, -((dow - WEEKDAY_INDEX[weekStart] + 7) % 7));
}

const SUPPLY = ["set", "adjust", "transfer", "waste", "actual_weight"] as const;
const DEMAND = ["hold", "release", "deduct", "override"] as const;

/** numeric string ("1.50") -> hundredths (150). Every amount here has at most two decimals. */
const toHundredths = (value: string | number | null) => Math.round(Number(value ?? 0) * 100);
const fromHundredths = (h: number) => (h / 100).toFixed(2);

type Entry = typeof stockEntries.$inferSelect;

/**
 * The pool an order line draws from: the location's own pool for that week if the owner set one, else the
 * global pool, else null (untracked). Locks the row so concurrent orders on the same pool take turns.
 */
export async function findPool(tx: DbOrTx, productId: string, locationId: string, weekStart: IsoDate): Promise<Entry | null> {
  const rows = await tx
    .select()
    .from(stockEntries)
    .where(
      and(
        eq(stockEntries.productId, productId),
        eq(stockEntries.weekStart, weekStart),
        or(eq(stockEntries.locationId, locationId), isNull(stockEntries.locationId)),
      ),
    )
    .for("update");
  return rows.find((r) => r.locationId === locationId) ?? rows.find((r) => r.locationId === null) ?? null;
}

/** What is left to sell in a pool, in hundredths of the sell unit. Sold out always wins (Rule 16). */
export async function availableHundredths(tx: DbOrTx, entry: Entry, unit: Unit, sellThroughPct: number): Promise<number> {
  if (entry.soldOut) return 0;
  const [sums] = await tx
    .select({
      supply: sql<string>`coalesce(sum(${stockMovements.qty}) filter (where ${inArray(stockMovements.reason, [...SUPPLY])}), 0)`,
      demand: sql<string>`coalesce(sum(${stockMovements.qty}) filter (where ${inArray(stockMovements.reason, [...DEMAND])}), 0)`,
    })
    .from(stockMovements)
    .where(eq(stockMovements.entryId, entry.id));
  const supply = toHundredths(sums?.supply ?? 0);
  const sellable = unit === "lb" ? Math.floor((supply * sellThroughPct) / 100) : supply;
  return sellable + toHundredths(sums?.demand ?? 0);
}

/**
 * Locks every pool the given products could draw from at a location in one stock week, in id order. Call it
 * before holding several lines, so two orders (or an order and a confirm) always lock pools in the same order
 * and never deadlock.
 */
export async function lockPoolsForProducts(tx: DbOrTx, productIds: string[], locationId: string, weekStart: IsoDate): Promise<void> {
  if (!productIds.length) return;
  await tx
    .select({ id: stockEntries.id })
    .from(stockEntries)
    .where(
      and(
        inArray(stockEntries.productId, productIds),
        eq(stockEntries.weekStart, weekStart),
        or(eq(stockEntries.locationId, locationId), isNull(stockEntries.locationId)),
      ),
    )
    .orderBy(stockEntries.id)
    .for("update");
}

/** Locks, in id order, every pool the given order lines have movements in (see linePositions). */
export async function lockPoolsOfLines(tx: DbOrTx, orderItemIds: string[]): Promise<string[]> {
  if (!orderItemIds.length) return [];
  const entryIds = (
    await tx
      .selectDistinct({ entryId: stockMovements.entryId })
      .from(stockMovements)
      .where(inArray(stockMovements.orderItemId, orderItemIds))
  ).map((r) => r.entryId);
  if (!entryIds.length) return [];
  await tx
    .select({ id: stockEntries.id })
    .from(stockEntries)
    .where(inArray(stockEntries.id, entryIds))
    .orderBy(stockEntries.id)
    .for("update");
  return entryIds;
}

export interface HoldRequest {
  productId: string;
  unit: Unit;
  locationId: string;
  /** Arizona date of the pickup slot; the stock week is derived from it. */
  slotDate: IsoDate;
  qty: number;
  orderItemId: string;
}

/**
 * Holds stock for one order line inside the order's transaction. The pool row lock from findPool serializes
 * concurrent holds on the same pool. Throws OutOfStockError when the pool has too
 * little, or when the product has no pool this week and `untracked_products` is `unavailable`.
 * Returns the pool id, or null when the product is untracked and sold freely.
 */
export async function holdLine(
  tx: DbOrTx,
  req: HoldRequest,
  settings: Pick<OwnerSettings, "stock_week_start" | "sell_through_pct" | "untracked_products">,
): Promise<string | null> {
  const pool = await findPool(tx, req.productId, req.locationId, stockWeekStart(req.slotDate, settings.stock_week_start));
  if (!pool) {
    if (settings.untracked_products === "available") return null;
    throw new OutOfStockError(req.productId);
  }
  const want = toHundredths(req.qty);
  if ((await availableHundredths(tx, pool, req.unit, settings.sell_through_pct)) < want) {
    throw new OutOfStockError(req.productId);
  }
  await tx.insert(stockMovements).values({
    entryId: pool.id,
    orderItemId: req.orderItemId,
    qty: fromHundredths(-want),
    reason: "hold",
  });
  return pool.id;
}

/**
 * Net hold and deduct per pool for the given order lines, in hundredths (negative = still taken).
 * Locks the pools first (in id order, so two callers never deadlock): a second transaction releasing the same
 * line waits, then reads the first one's movements and finds nothing left to give back.
 */
async function linePositions(tx: DbOrTx, orderItemIds: string[]) {
  if (!(await lockPoolsOfLines(tx, orderItemIds)).length) return [];
  const rows = await tx
    .select({
      orderItemId: stockMovements.orderItemId,
      entryId: stockMovements.entryId,
      held: sql<string>`coalesce(sum(${stockMovements.qty}) filter (where ${inArray(stockMovements.reason, ["hold", "release"])}), 0)`,
      deducted: sql<string>`coalesce(sum(${stockMovements.qty}) filter (where ${eq(stockMovements.reason, "deduct")}), 0)`,
    })
    .from(stockMovements)
    .where(inArray(stockMovements.orderItemId, orderItemIds))
    .groupBy(stockMovements.orderItemId, stockMovements.entryId);
  return rows.map((r) => ({
    orderItemId: r.orderItemId!,
    entryId: r.entryId,
    held: toHundredths(r.held),
    deducted: toHundredths(r.deducted),
  }));
}

/**
 * Confirm: turns each line's hold into a deduct (release the hold, deduct the same amount), so the pool is
 * unchanged and the sale is recorded. Safe to run twice: a line with no hold left does nothing.
 */
export async function deductHeld(tx: DbOrTx, orderItemIds: string[]): Promise<void> {
  const moves: (typeof stockMovements.$inferInsert)[] = [];
  for (const p of await linePositions(tx, orderItemIds)) {
    if (p.held >= 0) continue;
    const amount = -p.held;
    moves.push(
      { entryId: p.entryId, orderItemId: p.orderItemId, qty: fromHundredths(amount), reason: "release" },
      { entryId: p.entryId, orderItemId: p.orderItemId, qty: fromHundredths(-amount), reason: "deduct" },
    );
  }
  if (moves.length) await tx.insert(stockMovements).values(moves);
}

/**
 * Decline, expiry, cancel or an unavailable line: gives back everything the lines still take, whether held or
 * already deducted. Safe to run twice.
 */
export async function releaseLines(tx: DbOrTx, orderItemIds: string[]): Promise<void> {
  const moves: (typeof stockMovements.$inferInsert)[] = [];
  for (const p of await linePositions(tx, orderItemIds)) {
    const taken = -(p.held + p.deducted);
    if (taken <= 0) continue;
    moves.push({ entryId: p.entryId, orderItemId: p.orderItemId, qty: fromHundredths(taken), reason: "release" });
  }
  if (moves.length) await tx.insert(stockMovements).values(moves);
}
