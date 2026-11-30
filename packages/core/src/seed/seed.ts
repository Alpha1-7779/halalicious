// Idempotent seed: upserts the catalog and locations from SeedData in one transaction.
// Running it twice leaves the same rows. Seeded fields are overwritten with the seed values;
// location ↔ product links are only added, so later per-location toggles survive a re-run.

import { inArray, sql, type AnyColumn, type SQL } from "drizzle-orm";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgDatabase } from "drizzle-orm/pg-core";
import * as schema from "../db/schema";
import {
  categories,
  locationClosedDates,
  locationPickupRules,
  locationProducts,
  locations,
  optionGroups,
  productOptionGroups,
  products,
  type ProductUnit,
} from "../db/schema";
import type { SeedData } from "./data";

/** A database or an open transaction. */
export type SeedDb = PgDatabase<NodePgQueryResultHKT, typeof schema>;

export interface SeedCounts {
  categories: number;
  optionGroups: number;
  products: number;
  productOptionGroups: number;
  locations: number;
  pickupRules: number;
  closedDates: number;
  locationProducts: number;
}

/** `excluded.<column>`: the value the conflicting INSERT tried to write. */
const excluded = (column: AnyColumn): SQL => sql.raw(`excluded."${column.name}"`);
const now = sql`now()`;

/** Rule 6 of the spec: `lb` sells in 0.5 lb steps from 0.5 lb; `pc` and `pack` in whole units. */
export function quantityRules(unit: ProductUnit): { minQty: string; stepQty: string } {
  return unit === "lb" ? { minQty: "0.50", stepQty: "0.50" } : { minQty: "1.00", stepQty: "1.00" };
}

export async function seedDatabase(db: SeedDb, data: SeedData): Promise<SeedCounts> {
  return db.transaction(async (tx) => {
    const { catalog } = data;

    // 1. Categories, by slug.
    const categoryRows = await tx
      .insert(categories)
      .values(catalog.categories.map((c) => ({ slug: c.slug, name: c.name, sort: c.sort, active: true })))
      .onConflictDoUpdate({
        target: categories.slug,
        set: {
          name: excluded(categories.name),
          sort: excluded(categories.sort),
          active: excluded(categories.active),
          updatedAt: now,
        },
      })
      .returning({ id: categories.id, slug: categories.slug });
    const categoryId = new Map(categoryRows.map((r) => [r.slug, r.id]));

    // 2. Option groups, by id.
    await tx
      .insert(optionGroups)
      .values(catalog.optionGroups.map((g, i) => ({ id: g.id, label: g.label, choices: g.choices, sort: (i + 1) * 10 })))
      .onConflictDoUpdate({
        target: optionGroups.id,
        set: {
          label: excluded(optionGroups.label),
          choices: excluded(optionGroups.choices),
          sort: excluded(optionGroups.sort),
          updatedAt: now,
        },
      });

    // 3. Products, by PLU. Sort follows the order in catalog.json.
    const productRows = await tx
      .insert(products)
      .values(
        catalog.products.map((p, i) => ({
          plu: p.plu,
          barcode: p.barcode,
          categoryId: categoryId.get(p.category)!, // parseSeedData checked every category exists
          name: p.name,
          unit: p.unit,
          priceCents: p.priceCents,
          specialPriceCents: p.specialPriceCents,
          ...quantityRules(p.unit),
          active: p.active,
          sort: (i + 1) * 10,
        })),
      )
      .onConflictDoUpdate({
        target: products.plu,
        set: {
          barcode: excluded(products.barcode),
          categoryId: excluded(products.categoryId),
          name: excluded(products.name),
          unit: excluded(products.unit),
          priceCents: excluded(products.priceCents),
          specialPriceCents: excluded(products.specialPriceCents),
          minQty: excluded(products.minQty),
          stepQty: excluded(products.stepQty),
          active: excluded(products.active),
          sort: excluded(products.sort),
          updatedAt: now,
        },
      })
      .returning({ id: products.id, plu: products.plu });
    const productId = new Map(productRows.map((r) => [r.plu, r.id]));
    const seededProductIds = [...productId.values()];

    // 4. Product option groups: make the links of seeded products match the seed exactly.
    await tx.delete(productOptionGroups).where(inArray(productOptionGroups.productId, seededProductIds));
    const links = catalog.products.flatMap((p) => p.options.map((groupId) => ({ productId: productId.get(p.plu)!, groupId })));
    if (links.length) await tx.insert(productOptionGroups).values(links);

    // 5. Locations, by id. Inactive in the seed = hidden on the site.
    const locs = data.locations.locations;
    await tx
      .insert(locations)
      .values(
        locs.map((l, i) => ({
          id: l.id,
          kind: l.kind,
          name: l.name,
          address: l.address,
          city: l.city,
          state: l.state,
          zip: l.zip,
          confirmed: l.confirmed,
          hidden: !l.active,
          sort: (i + 1) * 10,
        })),
      )
      .onConflictDoUpdate({
        target: locations.id,
        set: {
          kind: excluded(locations.kind),
          name: excluded(locations.name),
          address: excluded(locations.address),
          city: excluded(locations.city),
          state: excluded(locations.state),
          zip: excluded(locations.zip),
          confirmed: excluded(locations.confirmed),
          hidden: excluded(locations.hidden),
          sort: excluded(locations.sort),
          updatedAt: now,
        },
      });

    // 6. Pickup rules (one row per location) and closed dates.
    await tx
      .insert(locationPickupRules)
      .values(
        locs.map((l) => ({
          locationId: l.id,
          weeklyHours: l.pickup.hours,
          slotMinutes: l.pickup.slotMinutes,
          leadMinutes: l.pickup.leadMinutes,
          daysAhead: l.pickup.daysAhead,
          maxPerSlot: l.pickup.maxPerSlot,
        })),
      )
      .onConflictDoUpdate({
        target: locationPickupRules.locationId,
        set: {
          weeklyHours: excluded(locationPickupRules.weeklyHours),
          slotMinutes: excluded(locationPickupRules.slotMinutes),
          leadMinutes: excluded(locationPickupRules.leadMinutes),
          daysAhead: excluded(locationPickupRules.daysAhead),
          maxPerSlot: excluded(locationPickupRules.maxPerSlot),
          updatedAt: now,
        },
      });

    const closed = locs.flatMap((l) =>
      l.pickup.closedDates.map((d) =>
        typeof d === "string"
          ? { locationId: l.id, date: d, reason: null }
          : { locationId: l.id, date: d.date, reason: d.reason ?? null },
      ),
    );
    if (closed.length) {
      await tx
        .insert(locationClosedDates)
        .values(closed)
        .onConflictDoUpdate({
          target: [locationClosedDates.locationId, locationClosedDates.date],
          set: { reason: excluded(locationClosedDates.reason), updatedAt: now },
        });
    }

    // 7. Every product at every location (owner narrows this down in Step 4 admin).
    const offered = locs.flatMap((l) => seededProductIds.map((id) => ({ locationId: l.id, productId: id })));
    await tx.insert(locationProducts).values(offered).onConflictDoNothing();

    return {
      categories: await tx.$count(categories),
      optionGroups: await tx.$count(optionGroups),
      products: await tx.$count(products),
      productOptionGroups: await tx.$count(productOptionGroups),
      locations: await tx.$count(locations),
      pickupRules: await tx.$count(locationPickupRules),
      closedDates: await tx.$count(locationClosedDates),
      locationProducts: await tx.$count(locationProducts),
    };
  });
}
