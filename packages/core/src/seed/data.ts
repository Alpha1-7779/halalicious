// Loads and validates the seed files in packages/core/seed/.

import { readFileSync } from "node:fs";
import path from "node:path";
import { Announcement, SeasonalSale } from "@halalicious/contracts";
import { z } from "zod";
import { LOCATION_KINDS, PRODUCT_UNITS, WEEKDAYS } from "../db/schema";

export const DEFAULT_SEED_DIR = path.resolve(import.meta.dirname, "../../seed");

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "expected HH:MM");
const cents = z.number().int().nonnegative();

const DayHours = z.object({ open: z.boolean(), from: hhmm, to: hhmm });

const CatalogFile = z.object({
  categories: z
    .array(z.object({ slug: z.string().min(1), name: z.string().min(1), sort: z.number().int() }))
    .min(1),
  optionGroups: z
    .array(z.object({ id: z.string().min(1), label: z.string().min(1), choices: z.array(z.string().min(1)).min(1) }))
    .min(1),
  products: z
    .array(
      z.object({
        plu: z.number().int().positive(),
        name: z.string().min(1),
        category: z.string().min(1),
        unit: z.enum(PRODUCT_UNITS),
        priceCents: cents.nullable(),
        specialPriceCents: cents.nullable(),
        options: z.array(z.string()),
        active: z.boolean(),
        barcode: z.string().min(1).nullable(),
      }),
    )
    .min(1),
});

const LocationsFile = z.object({
  locations: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "expected a lowercase slug"),
        kind: z.enum(LOCATION_KINDS),
        name: z.string().min(1),
        address: z.string().min(1),
        city: z.string().min(1),
        state: z.string().min(1),
        zip: z.string().min(1),
        confirmed: z.boolean(),
        active: z.boolean(),
        pickup: z.object({
          hours: z.object(Object.fromEntries(WEEKDAYS.map((d) => [d, DayHours])) as Record<
            (typeof WEEKDAYS)[number],
            typeof DayHours
          >),
          slotMinutes: z.union([z.literal(15), z.literal(30), z.literal(60)]),
          leadMinutes: z.number().int().nonnegative(),
          daysAhead: z.number().int().nonnegative(),
          maxPerSlot: z.number().int().nonnegative(),
          closedDates: z.array(
            z.union([
              z.iso.date(),
              z.object({ date: z.iso.date(), reason: z.string().nullable().optional() }),
            ]),
          ),
        }),
      }),
    )
    .min(1),
});

/** preorder.json: initial values for the owner settings `seasonal_sale` and `announcement`. */
const SiteFile = z.object({
  seasonalSale: SeasonalSale,
  announcement: Announcement,
});

export type CatalogSeed = z.infer<typeof CatalogFile>;
export type LocationsSeed = z.infer<typeof LocationsFile>;
/** settings.json: default owner settings (Steps 3-4 spec). Values are validated by their contracts when read. */
const SettingsFile = z.object({
  settings: z.record(z.string().regex(/^[a-z][a-z0-9_]*$/, "setting keys are snake_case"), z.json()),
});

export type SiteSeed = z.infer<typeof SiteFile>;
export type SettingsSeed = Record<string, z.infer<ReturnType<typeof z.json>>>;
export interface SeedData {
  catalog: CatalogSeed;
  locations: LocationsSeed;
  /** null = no site settings to seed. */
  site: SiteSeed | null;
  /** Default owner settings; empty = none to seed. */
  settings: SettingsSeed;
}

/** Validates raw seed objects and their cross-references. Throws with every problem found. */
export function parseSeedData(raw: { catalog: unknown; locations: unknown; site?: unknown; settings?: unknown }): SeedData {
  const catalog = CatalogFile.parse(raw.catalog);
  const locations = LocationsFile.parse(raw.locations);
  const site = raw.site === undefined ? null : SiteFile.parse(raw.site);
  const ownerSettings = raw.settings === undefined ? {} : SettingsFile.parse(raw.settings).settings;

  const problems: string[] = [];
  const dupes = (values: (string | number)[]) => values.filter((v, i) => values.indexOf(v) !== i);
  for (const slug of dupes(catalog.categories.map((c) => c.slug))) problems.push(`duplicate category ${slug}`);
  for (const id of dupes(catalog.optionGroups.map((g) => g.id))) problems.push(`duplicate option group ${id}`);
  for (const plu of dupes(catalog.products.map((p) => p.plu))) problems.push(`duplicate PLU ${plu}`);
  for (const id of dupes(locations.locations.map((l) => l.id))) problems.push(`duplicate location ${id}`);

  const categorySlugs = new Set(catalog.categories.map((c) => c.slug));
  const groupIds = new Set(catalog.optionGroups.map((g) => g.id));
  for (const p of catalog.products) {
    if (!categorySlugs.has(p.category)) problems.push(`PLU ${p.plu}: unknown category "${p.category}"`);
    for (const o of p.options) if (!groupIds.has(o)) problems.push(`PLU ${p.plu}: unknown option group "${o}"`);
    if (p.specialPriceCents !== null && (p.priceCents === null || p.specialPriceCents >= p.priceCents)) {
      problems.push(`PLU ${p.plu}: special price must be below the regular price`);
    }
  }
  for (const l of locations.locations) {
    for (const [day, h] of Object.entries(l.pickup.hours)) {
      if (h.open && h.from >= h.to) problems.push(`location ${l.id}: ${day} opens at or after it closes`);
    }
  }

  for (const key of ["seasonal_sale", "announcement"]) {
    if (key in ownerSettings) problems.push(`settings.json: ${key} belongs in preorder.json`);
  }

  if (problems.length) throw new Error(`Invalid seed data:\n- ${problems.join("\n- ")}`);
  return { catalog, locations, site, settings: ownerSettings };
}

/** Reads catalog.json, locations.json, preorder.json and settings.json from `dir` (default packages/core/seed). */
export function loadSeedData(dir: string = DEFAULT_SEED_DIR): SeedData {
  const read = (file: string): unknown => JSON.parse(readFileSync(path.join(dir, file), "utf8"));
  return parseSeedData({ catalog: read("catalog.json"), locations: read("locations.json"), site: read("preorder.json"), settings: read("settings.json") });
}
