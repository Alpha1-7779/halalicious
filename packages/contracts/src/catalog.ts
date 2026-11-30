import { z } from "zod";
import { Cents } from "./money";
import { LocationId } from "./locations";

export const Unit = z.enum(["lb", "pc", "pack"]);
export type Unit = z.infer<typeof Unit>;

export const CatalogQuery = z.object({ locationId: LocationId });
export type CatalogQuery = z.infer<typeof CatalogQuery>;

/** A choice group the product offers, e.g. Cut: Curry cut, Medium pieces, … */
export const ProductOption = z.object({
  id: z.string(),
  label: z.string(),
  choices: z.array(z.string()),
});
export type ProductOption = z.infer<typeof ProductOption>;

export const CatalogProduct = z.object({
  id: z.uuid(),
  plu: z.number().int(),
  name: z.string(),
  description: z.string().nullable(),
  unit: Unit,
  /** Price to charge now (special applied), per unit. null = "Ask for price". */
  priceCents: Cents.nullable(),
  /** Set only while a special is active: the regular price to show struck through. */
  regularPriceCents: Cents.nullable(),
  /** When the active special ends (UTC ISO); null when there is no special or it has no end. */
  specialEndsAt: z.iso.datetime().nullable(),
  /** Smallest quantity and increment, in `unit` (0.5 for lb, 1 for pc and pack). */
  minQty: z.number().positive(),
  stepQty: z.number().positive(),
  options: z.array(ProductOption),
  imageUrl: z.string().nullable(),
}).refine((p) => p.unit === "lb" || (Number.isInteger(p.minQty) && Number.isInteger(p.stepQty)), {
  message: "pc and pack products use whole-number quantities",
  path: ["minQty"],
});
export type CatalogProduct = z.infer<typeof CatalogProduct>;

export const CatalogCategory = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  products: z.array(CatalogProduct),
});
export type CatalogCategory = z.infer<typeof CatalogCategory>;

/** Categories in sort order; categories with no products at this location are left out. */
export const CatalogResponse = z.object({
  locationId: LocationId,
  categories: z.array(CatalogCategory),
});
export type CatalogResponse = z.infer<typeof CatalogResponse>;

/** Products with an active special at the location, in catalog order. */
export const SpecialsResponse = z.object({
  locationId: LocationId,
  products: z.array(CatalogProduct),
});
export type SpecialsResponse = z.infer<typeof SpecialsResponse>;
