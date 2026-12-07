// Database schema. Step 1 shipped `settings`; Step 2 adds the catalog and locations.
// Orders, stock and outbox tables arrive in Steps 3–4 (see the architecture doc).

import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  time,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

/** Business settings as key/value pairs (cut-off hours, reminder delay, contact numbers). */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------- catalog ----------

export const PRODUCT_UNITS = ["lb", "pc", "pack"] as const;
export type ProductUnit = (typeof PRODUCT_UNITS)[number];
export const productUnit = pgEnum("product_unit", PRODUCT_UNITS);

export const categories = pgTable("categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  sort: integer("sort").notNull().default(0),
  active: boolean("active").notNull().default(true),
  ...timestamps,
});

/** Choice groups a product can offer: `cut`, `bone`, `skin`, `clean`. */
export const optionGroups = pgTable("option_groups", {
  id: text("id").primaryKey(),
  label: text("label").notNull(),
  choices: jsonb("choices").$type<string[]>().notNull(),
  sort: integer("sort").notNull().default(0),
  ...timestamps,
});

/**
 * `price_cents` null = "Ask for price". A special applies only while
 * `special_starts_at <= now < special_ends_at` (null bound = open); services decide that.
 */
export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    plu: integer("plu").notNull().unique(),
    barcode: text("barcode").unique(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    description: text("description"),
    unit: productUnit("unit").notNull(),
    priceCents: integer("price_cents"),
    specialPriceCents: integer("special_price_cents"),
    specialStartsAt: timestamp("special_starts_at", { withTimezone: true }),
    specialEndsAt: timestamp("special_ends_at", { withTimezone: true }),
    minQty: numeric("min_qty", { precision: 6, scale: 2 }).notNull().default("1"),
    stepQty: numeric("step_qty", { precision: 6, scale: 2 }).notNull().default("1"),
    imageUrl: text("image_url"),
    active: boolean("active").notNull().default(true),
    sort: integer("sort").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index("products_category_id_idx").on(t.categoryId),
    check("products_price_nonneg", sql`${t.priceCents} IS NULL OR ${t.priceCents} >= 0`),
    // A special needs a regular price to be lower than; a plain `<` would pass when price is NULL.
    check(
      "products_special_below_price",
      sql`${t.specialPriceCents} IS NULL OR (${t.priceCents} IS NOT NULL AND ${t.specialPriceCents} >= 0 AND ${t.specialPriceCents} < ${t.priceCents})`,
    ),
    check(
      "products_special_window",
      sql`${t.specialStartsAt} IS NULL OR ${t.specialEndsAt} IS NULL OR ${t.specialEndsAt} > ${t.specialStartsAt}`,
    ),
    check("products_qty_positive", sql`${t.minQty} > 0 AND ${t.stepQty} > 0`),
    // Spec rule 6: only `lb` sells in fractions; `pc` and `pack` use whole numbers.
    check(
      "products_whole_units",
      sql`${t.unit} = 'lb' OR (${t.minQty} = trunc(${t.minQty}) AND ${t.stepQty} = trunc(${t.stepQty}))`,
    ),
  ],
);

export const productOptionGroups = pgTable(
  "product_option_groups",
  {
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    groupId: text("group_id")
      .notNull()
      .references(() => optionGroups.id, { onDelete: "restrict" }),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.groupId] }),
    index("product_option_groups_group_id_idx").on(t.groupId),
  ],
);

// ---------- locations ----------

export const LOCATION_KINDS = ["storefront", "truck"] as const;
export type LocationKind = (typeof LOCATION_KINDS)[number];
export const locationKind = pgEnum("location_kind", LOCATION_KINDS);

export const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type Weekday = (typeof WEEKDAYS)[number];
/** Opening hours per weekday in Arizona time, `from`/`to` as "HH:MM". */
export type WeeklyHours = Record<Weekday, { open: boolean; from: string; to: string }>;

/** Storefront or truck stop. `id` is a readable slug (`mesa`). Hidden or deleted = not listed. */
export const locations = pgTable("locations", {
  id: text("id").primaryKey(),
  kind: locationKind("kind").notNull(),
  name: text("name").notNull(),
  address: text("address").notNull(),
  city: text("city").notNull(),
  state: text("state").notNull(),
  zip: text("zip").notNull(),
  mapUrl: text("map_url"),
  whatsappUrl: text("whatsapp_url"),
  confirmed: boolean("confirmed").notNull().default(false),
  hidden: boolean("hidden").notNull().default(false),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  sort: integer("sort").notNull().default(0),
  ...timestamps,
});

export const locationPickupRules = pgTable(
  "location_pickup_rules",
  {
    locationId: text("location_id")
      .primaryKey()
      .references(() => locations.id, { onDelete: "cascade" }),
    weeklyHours: jsonb("weekly_hours").$type<WeeklyHours>().notNull(),
    slotMinutes: integer("slot_minutes").notNull(),
    leadMinutes: integer("lead_minutes").notNull(),
    daysAhead: integer("days_ahead").notNull(),
    /** 0 = no limit. Applied from Step 3, when orders exist. */
    maxPerSlot: integer("max_per_slot").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    check("pickup_rules_slot_minutes", sql`${t.slotMinutes} IN (15, 30, 60)`),
    check(
      "pickup_rules_nonneg",
      sql`${t.leadMinutes} >= 0 AND ${t.daysAhead} >= 0 AND ${t.maxPerSlot} >= 0`,
    ),
  ],
);

export const locationClosedDates = pgTable(
  "location_closed_dates",
  {
    locationId: text("location_id")
      .notNull()
      .references(() => locations.id, { onDelete: "cascade" }),
    /** Calendar date in Arizona time. */
    date: date("date").notNull(),
    reason: text("reason"),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.locationId, t.date] })],
);

/**
 * Owner-published pickup times (ADR-0002): the only source of pickup availability.
 * A date with no window is "Not available". `sample` rows are generated by the seed for the test
 * site; re-seeding replaces them and never touches the owner's rows.
 */
export const pickupWindows = pgTable(
  "pickup_windows",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    locationId: text("location_id")
      .notNull()
      .references(() => locations.id, { onDelete: "cascade" }),
    /** Calendar date in Arizona time. */
    date: date("date").notNull(),
    /** Arizona wall-clock times, "HH:MM:SS". */
    startsAt: time("starts_at").notNull(),
    endsAt: time("ends_at").notNull(),
    sample: boolean("sample").notNull().default(false),
    note: text("note"),
    ...timestamps,
  },
  (t) => [
    // Also serves lookups by (location_id, date): the unique index has that prefix.
    unique("pickup_windows_location_date_start").on(t.locationId, t.date, t.startsAt),
    check("pickup_windows_ends_after_start", sql`${t.endsAt} > ${t.startsAt}`),
  ],
);

export const locationProducts = pgTable(
  "location_products",
  {
    locationId: text("location_id")
      .notNull()
      .references(() => locations.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    active: boolean("active").notNull().default(true),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.locationId, t.productId] }),
    index("location_products_product_id_idx").on(t.productId),
  ],
);
