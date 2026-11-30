// Catalog: what a location sells (spec rule 3) and the effective price (rule 2).
// The API returns the price to charge; the browser never decides whether a special applies.

import type { CatalogCategory, CatalogProduct } from "@halalicious/contracts";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb } from "../db/client";
import { categories, locationProducts, optionGroups, productOptionGroups, products } from "../db/schema";
import { requireVisibleLocation, type ServiceOptions } from "./locations";

export interface PriceFields {
  priceCents: number | null;
  specialPriceCents: number | null;
  specialStartsAt: Date | null;
  specialEndsAt: Date | null;
}

export interface EffectivePrice {
  /** Price to charge now; null = "Ask for price". */
  priceCents: number | null;
  /** Regular price for the strike-through; set only while a special is active. */
  regularPriceCents: number | null;
  specialEndsAt: string | null;
}

/**
 * A special is active when it is set, lower than the regular price, and
 * `specialStartsAt <= now < specialEndsAt` (a null bound is open).
 */
export function isSpecialActive(p: PriceFields, now: Date): boolean {
  if (p.specialPriceCents === null || p.priceCents === null) return false;
  if (p.specialPriceCents >= p.priceCents) return false;
  const t = now.getTime();
  if (p.specialStartsAt && t < p.specialStartsAt.getTime()) return false;
  if (p.specialEndsAt && t >= p.specialEndsAt.getTime()) return false;
  return true;
}

export function effectivePrice(p: PriceFields, now: Date): EffectivePrice {
  if (!isSpecialActive(p, now)) return { priceCents: p.priceCents, regularPriceCents: null, specialEndsAt: null };
  return {
    priceCents: p.specialPriceCents,
    regularPriceCents: p.priceCents,
    specialEndsAt: p.specialEndsAt?.toISOString() ?? null,
  };
}

/** Active products in active categories with an active link to the location, in catalog order. */
async function loadCategories(locationId: string, { db = getDb(), now = new Date() }: ServiceOptions) {
  const rows = await db
    .select({
      categoryId: categories.id,
      categorySlug: categories.slug,
      categoryName: categories.name,
      id: products.id,
      plu: products.plu,
      name: products.name,
      description: products.description,
      unit: products.unit,
      priceCents: products.priceCents,
      specialPriceCents: products.specialPriceCents,
      specialStartsAt: products.specialStartsAt,
      specialEndsAt: products.specialEndsAt,
      minQty: products.minQty,
      stepQty: products.stepQty,
      imageUrl: products.imageUrl,
    })
    .from(products)
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .innerJoin(
      locationProducts,
      and(eq(locationProducts.productId, products.id), eq(locationProducts.locationId, locationId)),
    )
    .where(and(eq(products.active, true), eq(categories.active, true), eq(locationProducts.active, true)))
    .orderBy(asc(categories.sort), asc(categories.name), asc(products.sort), asc(products.plu));

  const optionRows = rows.length
    ? await db
        .select({
          productId: productOptionGroups.productId,
          id: optionGroups.id,
          label: optionGroups.label,
          choices: optionGroups.choices,
        })
        .from(productOptionGroups)
        .innerJoin(optionGroups, eq(optionGroups.id, productOptionGroups.groupId))
        .where(inArray(productOptionGroups.productId, rows.map((r) => r.id)))
        .orderBy(asc(optionGroups.sort), asc(optionGroups.id))
    : [];
  const optionsByProduct = new Map<string, CatalogProduct["options"]>();
  for (const { productId, ...option } of optionRows) {
    const list = optionsByProduct.get(productId) ?? [];
    list.push(option);
    optionsByProduct.set(productId, list);
  }

  const byCategory = new Map<string, CatalogCategory>();
  for (const r of rows) {
    let category = byCategory.get(r.categoryId);
    if (!category) {
      category = { id: r.categoryId, slug: r.categorySlug, name: r.categoryName, products: [] };
      byCategory.set(r.categoryId, category);
    }
    category.products.push({
      id: r.id,
      plu: r.plu,
      name: r.name,
      description: r.description,
      unit: r.unit,
      ...effectivePrice(r, now),
      minQty: Number(r.minQty),
      stepQty: Number(r.stepQty),
      options: optionsByProduct.get(r.id) ?? [],
      imageUrl: r.imageUrl,
    });
  }
  return [...byCategory.values()];
}

/** The catalog at a visible location. Throws LocationNotFoundError otherwise. */
export async function getCatalog(locationId: string, opts: ServiceOptions = {}): Promise<CatalogCategory[]> {
  await requireVisibleLocation(locationId, opts);
  return loadCategories(locationId, opts);
}

/** Products with an active special at a visible location, in catalog order. */
export async function getSpecials(locationId: string, opts: ServiceOptions = {}): Promise<CatalogProduct[]> {
  const catalog = await getCatalog(locationId, opts);
  return catalog.flatMap((c) => c.products).filter((p) => p.regularPriceCents !== null);
}
