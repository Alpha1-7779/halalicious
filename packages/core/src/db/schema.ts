// Database schema. Step 1 shipped `settings`; Step 2 the catalog and locations; Step 2b pickup windows;
// Steps 3-4 (spec docs/specs/step-3-4-ordering-and-admin.md) orders, stock, outbox, staff, prices, banners.

import {
  ITEM_AVAILABILITIES,
  ORDER_SOURCES,
  ORDER_STATUSES,
  OUTBOX_CHANNELS,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
} from "@halalicious/contracts";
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
    // Postgres numeric accepts NaN and sorts it above every number, so `> 0` alone lets it through.
    check("products_qty_not_nan", sql`${t.minQty} <> 'NaN' AND ${t.stepQty} <> 'NaN'`),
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

// =====================================================================================================
// Steps 3-4: staff, customers, orders, outbox, stock, prices, images, banners, settings history,
// integrations, payments. Money in integer cents, weights numeric, times UTC (rules in the spec).
// =====================================================================================================

/** E.164 phone, e.g. +14805550101. */
const E164 = sql`'^\\+[1-9][0-9]{7,14}$'`;

// ---------- staff (owner, manager, staff) ----------

export const STAFF_ROLES = ["owner", "manager", "staff"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];
export const staffRole = pgEnum("staff_role", STAFF_ROLES);

/** Admin users. Sign-in by email code (ADR-0003); only active rows can sign in. */
export const staff = pgTable(
  "staff",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    role: staffRole("role").notNull(),
    active: boolean("active").notNull().default(true),
    lastSignInAt: timestamp("last_sign_in_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [check("staff_email_lowercase", sql`${t.email} = lower(${t.email})`)],
);

/** Locations a `staff`-role user works; owner and manager see every location. */
export const staffLocations = pgTable(
  "staff_locations",
  {
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    locationId: text("location_id")
      .notNull()
      .references(() => locations.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.staffId, t.locationId] }), index("staff_locations_location_id_idx").on(t.locationId)],
);

// ---------- customers ----------

/** One row per phone number. Guests have no user_id; signing in (ADR-0003) fills it. */
export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    phone: text("phone").notNull().unique(),
    email: text("email"),
    /** Better Auth customer user id (T15); text so the auth tables can arrive in their own migration. */
    userId: text("user_id"),
    preferredLocationId: text("preferred_location_id").references(() => locations.id, { onDelete: "set null" }),
    preferredCuts: jsonb("preferred_cuts").$type<Record<string, string>>().notNull().default({}),
    marketingOptIn: boolean("marketing_opt_in").notNull().default(false),
    blockedAt: timestamp("blocked_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("customers_phone_e164", sql`${t.phone} ~ ${E164}`),
    check("customers_email_lowercase", sql`${t.email} IS NULL OR ${t.email} = lower(${t.email})`),
    index("customers_email_idx").on(t.email),
    index("customers_user_id_idx").on(t.userId),
  ],
);

// ---------- integrations (designed now, off by default; T36) ----------

export const integrations = pgTable("integrations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  /** SHA-256 of the API key; the key itself is shown once and never stored. */
  keyHash: text("key_hash").notNull().unique(),
  scopes: text("scopes").array().notNull().default(sql`'{}'::text[]`),
  active: boolean("active").notNull().default(false),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  ...timestamps,
});

// ---------- orders ----------

// Enum values come from @halalicious/contracts, the one source shared with the api and web.
export { ITEM_AVAILABILITIES, ORDER_SOURCES, ORDER_STATUSES, OUTBOX_CHANNELS, PAYMENT_METHODS, PAYMENT_STATUSES };

export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const orderStatus = pgEnum("order_status", ORDER_STATUSES);

export const orderSource = pgEnum("order_source", ORDER_SOURCES);

export const paymentStatus = pgEnum("payment_status", PAYMENT_STATUSES);

export const paymentMethod = pgEnum("payment_method", PAYMENT_METHODS);

/** Per-year counter behind order numbers `YY-NNNN` (#26-0001), locked in the create transaction. */
export const orderNumberCounters = pgTable(
  "order_number_counters",
  {
    year: integer("year").primaryKey(),
    lastValue: integer("last_value").notNull().default(0),
  },
  (t) => [check("order_number_counters_nonneg", sql`${t.lastValue} >= 0`)],
);

/** Orders are never deleted: every reference to them is restrict or set null. */
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Human number shown to customers, `YY-NNNN`. */
    number: text("number").notNull().unique(),
    /** SHA-256 of the status-page token; the token itself is only in the customer's link. */
    publicTokenHash: text("public_token_hash").notNull().unique(),
    /** Null for walk-in sales without customer details. */
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "restrict" }),
    locationId: text("location_id")
      .notNull()
      .references(() => locations.id, { onDelete: "restrict" }),
    locationName: text("location_name").notNull(),
    locationAddress: text("location_address").notNull(),
    /**
     * Name and email as typed for this order. Every message about the order goes here, never to whatever
     * `customers.email` says later, so typing someone else's phone at checkout cannot redirect their mail.
     */
    customerName: text("customer_name"),
    customerEmail: text("customer_email"),
    /** Slot the customer asked for; null for walk-in. */
    requestedSlotAt: timestamp("requested_slot_at", { withTimezone: true }),
    /** Pickup time the owner confirmed. */
    pickupAt: timestamp("pickup_at", { withTimezone: true }),
    status: orderStatus("status").notNull().default("pending"),
    source: orderSource("source").notNull().default("web"),
    paymentStatus: paymentStatus("payment_status").notNull().default("unpaid"),
    paymentMethod: paymentMethod("payment_method"),
    /** Estimate of priced lines only; "Ask for price" lines are priced at pickup. */
    estTotalCents: integer("est_total_cents").notNull().default(0),
    hasAskForPrice: boolean("has_ask_for_price").notNull().default(false),
    customerNote: text("customer_note"),
    ownerNote: text("owner_note"),
    statusReason: text("status_reason"),
    idempotencyKey: text("idempotency_key").unique(),
    createdByStaffId: uuid("created_by_staff_id").references(() => staff.id, { onDelete: "set null" }),
    integrationId: uuid("integration_id").references(() => integrations.id, { onDelete: "restrict" }),
    externalRef: text("external_ref"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("orders_number_format", sql`${t.number} ~ '^[0-9]{2}-[0-9]{4,}$'`),
    check("orders_est_total_nonneg", sql`${t.estTotalCents} >= 0`),
    check("orders_slot_unless_walk_in", sql`${t.source} = 'walk_in' OR ${t.requestedSlotAt} IS NOT NULL`),
    check("orders_customer_unless_walk_in", sql`${t.source} = 'walk_in' OR ${t.customerId} IS NOT NULL`),
    check("orders_customer_email_lowercase", sql`${t.customerEmail} IS NULL OR ${t.customerEmail} = lower(${t.customerEmail})`),
    check("orders_external_ref_needs_integration", sql`${t.externalRef} IS NULL OR ${t.integrationId} IS NOT NULL`),
    unique("orders_integration_external_ref").on(t.integrationId, t.externalRef),
    index("orders_status_slot_idx").on(t.status, t.requestedSlotAt),
    index("orders_location_slot_idx").on(t.locationId, t.requestedSlotAt),
    index("orders_customer_id_idx").on(t.customerId),
    // Account pages list orders by the email typed for them (Rule 19).
    index("orders_customer_email_idx").on(t.customerEmail),
    index("orders_created_at_idx").on(t.createdAt),
  ],
);

export const itemAvailability = pgEnum("item_availability", ITEM_AVAILABILITIES);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    nameSnapshot: text("name_snapshot").notNull(),
    unit: productUnit("unit").notNull(),
    qty: numeric("qty", { precision: 8, scale: 2 }).notNull(),
    /** Price charged per unit at order time; null = "Ask for price". */
    unitPriceCents: integer("unit_price_cents"),
    /** round(unit price x qty); null when the price is asked at pickup. */
    lineEstCents: integer("line_est_cents"),
    options: jsonb("options").$type<Record<string, string>>().notNull().default({}),
    availability: itemAvailability("availability").notNull().default("ok"),
    fulfilledFromLocationId: text("fulfilled_from_location_id").references(() => locations.id, { onDelete: "set null" }),
    stockOverride: boolean("stock_override").notNull().default(false),
    stockNote: text("stock_note"),
    actualWeightLb: numeric("actual_weight_lb", { precision: 8, scale: 2 }),
    sort: integer("sort").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    check("order_items_qty_positive", sql`${t.qty} > 0 AND ${t.qty} <> 'NaN'`),
    check("order_items_actual_weight_positive", sql`${t.actualWeightLb} IS NULL OR (${t.actualWeightLb} > 0 AND ${t.actualWeightLb} <> 'NaN')`),
    check("order_items_prices_nonneg", sql`(${t.unitPriceCents} IS NULL OR ${t.unitPriceCents} >= 0) AND (${t.lineEstCents} IS NULL OR ${t.lineEstCents} >= 0)`),
    check("order_items_estimate_needs_price", sql`${t.lineEstCents} IS NULL OR ${t.unitPriceCents} IS NOT NULL`),
    index("order_items_order_id_idx").on(t.orderId),
    index("order_items_product_id_idx").on(t.productId),
  ],
);

export const ACTOR_TYPES = ["customer", "staff", "system", "token", "integration"] as const;
export const actorType = pgEnum("actor_type", ACTOR_TYPES);

/** Audit trail: one row per status change or edit, written in the same transaction. */
export const orderEvents = pgTable(
  "order_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    actorType: actorType("actor_type").notNull(),
    actorId: text("actor_id"),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("order_events_order_at_idx").on(t.orderId, t.at)],
);

export const ACTION_TOKEN_ACTIONS = ["confirm", "decline"] as const;
export const actionTokenAction = pgEnum("action_token_action", ACTION_TOKEN_ACTIONS);

/** One-time links in owner email and Telegram: only the SHA-256 hash is stored; 48 h; single use. */
export const actionTokens = pgTable(
  "action_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    action: actionTokenAction("action").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("action_tokens_order_id_idx").on(t.orderId)],
);

// ---------- outbox (golden rule 8) ----------

export const outboxChannel = pgEnum("outbox_channel", OUTBOX_CHANNELS);
export const OUTBOX_STATUSES = ["pending", "sent", "failed"] as const;
export const outboxStatus = pgEnum("outbox_status", OUTBOX_STATUSES);

/** Messages written in the same transaction as the change; the worker sends and retries them. */
export const outbox = pgTable(
  "outbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventType: text("event_type").notNull(),
    channel: outboxChannel("channel").notNull(),
    recipient: text("recipient").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    status: outboxStatus("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    lastError: text("last_error"),
    orderId: uuid("order_id").references(() => orders.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (t) => [
    check("outbox_attempts_nonneg", sql`${t.attempts} >= 0`),
    // The worker only ever looks for due pending rows.
    index("outbox_due_idx").on(t.nextAttemptAt).where(sql`${t.status} = 'pending'`),
    index("outbox_order_id_idx").on(t.orderId),
  ],
);

// ---------- stock (spec rules 12-17) ----------

export const STOCK_SCOPES = ["global", "location"] as const;
export const stockScope = pgEnum("stock_scope", STOCK_SCOPES);

export const STOCK_REASONS = ["set", "hold", "release", "deduct", "transfer", "override", "adjust", "waste", "actual_weight"] as const;
export const stockReason = pgEnum("stock_reason", STOCK_REASONS);

/** Weekly stock per product: one global pool or one pool per location. */
export const stockEntries = pgTable(
  "stock_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    /** First day of the stock week (setting stock_week_start), Arizona date. */
    weekStart: date("week_start").notNull(),
    scope: stockScope("scope").notNull(),
    locationId: text("location_id").references(() => locations.id, { onDelete: "restrict" }),
    /** Pieces or packs counted; for lb items the number of pieces of `weight_per_count_lb`. */
    count: numeric("count", { precision: 10, scale: 2 }).notNull(),
    weightPerCountLb: numeric("weight_per_count_lb", { precision: 8, scale: 2 }),
    costPerLbCents: integer("cost_per_lb_cents"),
    /** Manual Sold out switch: always wins over the counted quantity. */
    soldOut: boolean("sold_out").notNull().default(false),
    createdByStaffId: uuid("created_by_staff_id").references(() => staff.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    check("stock_entries_scope_location", sql`(${t.scope} = 'location') = (${t.locationId} IS NOT NULL)`),
    check("stock_entries_count_nonneg", sql`${t.count} >= 0 AND ${t.count} <> 'NaN'`),
    check("stock_entries_weight_positive", sql`${t.weightPerCountLb} IS NULL OR (${t.weightPerCountLb} > 0 AND ${t.weightPerCountLb} <> 'NaN')`),
    check("stock_entries_cost_nonneg", sql`${t.costPerLbCents} IS NULL OR ${t.costPerLbCents} >= 0`),
    // One global pool and at most one pool per location, per product per week.
    unique("stock_entries_product_week_location").on(t.productId, t.weekStart, t.locationId).nullsNotDistinct(),
    index("stock_entries_week_idx").on(t.weekStart),
    // The unique key leads with product_id; deleting or checking a location needs its own index.
    index("stock_entries_location_id_idx").on(t.locationId),
  ],
);

/** Every stock change; available stock is the sum of an entry's movements (signed, in sell units). */
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entryId: uuid("entry_id")
      .notNull()
      .references(() => stockEntries.id, { onDelete: "restrict" }),
    orderItemId: uuid("order_item_id").references(() => orderItems.id, { onDelete: "set null" }),
    qty: numeric("qty", { precision: 10, scale: 2 }).notNull(),
    reason: stockReason("reason").notNull(),
    staffId: uuid("staff_id").references(() => staff.id, { onDelete: "set null" }),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("stock_movements_qty_not_nan", sql`${t.qty} <> 'NaN'`),
    index("stock_movements_entry_id_idx").on(t.entryId),
    index("stock_movements_order_item_id_idx").on(t.orderItemId),
  ],
);

// ---------- per-location prices (Settings > Prices) ----------

export const locationPrices = pgTable(
  "location_prices",
  {
    locationId: text("location_id")
      .notNull()
      .references(() => locations.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    priceCents: integer("price_cents"),
    specialPriceCents: integer("special_price_cents"),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.locationId, t.productId] }),
    index("location_prices_product_id_idx").on(t.productId),
    check("location_prices_price_nonneg", sql`${t.priceCents} IS NULL OR ${t.priceCents} >= 0`),
    check(
      "location_prices_special_below_price",
      sql`${t.specialPriceCents} IS NULL OR (${t.priceCents} IS NOT NULL AND ${t.specialPriceCents} >= 0 AND ${t.specialPriceCents} < ${t.priceCents})`,
    ),
  ],
);

// ---------- images (Cloudflare R2, resized to WebP on upload) ----------

/** One uploaded image; `variants` maps width to its R2 object key, e.g. { "400": "img/…-400.webp" }. */
export const images = pgTable("images", {
  id: uuid("id").primaryKey().defaultRandom(),
  variants: jsonb("variants").$type<Record<string, string>>().notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  alt: text("alt").notNull().default(""),
  purpose: text("purpose").notNull(),
  uploadedByStaffId: uuid("uploaded_by_staff_id").references(() => staff.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------- banners (announcements only; never change prices) ----------

export const BANNER_STATUSES = ["draft", "live", "paused"] as const;
export const bannerStatus = pgEnum("banner_status", BANNER_STATUSES);
export const BANNER_AUDIENCES = ["everyone", "locations", "signed_in"] as const;
export const bannerAudience = pgEnum("banner_audience", BANNER_AUDIENCES);

export const banners = pgTable(
  "banners",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    headline: text("headline").notNull(),
    body: text("body"),
    imageId: uuid("image_id").references(() => images.id, { onDelete: "set null" }),
    ctaLabel: text("cta_label"),
    /** Where the button goes: { kind: product|category|location|page|call|whatsapp, value }. */
    ctaTarget: jsonb("cta_target").$type<{ kind: string; value: string }>(),
    placements: text("placements").array().notNull(),
    audience: bannerAudience("audience").notNull().default("everyone"),
    locationIds: text("location_ids").array().notNull().default(sql`'{}'::text[]`),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull().defaultNow(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    priority: integer("priority").notNull().default(0),
    theme: text("theme").notNull().default("saffron"),
    status: bannerStatus("status").notNull().default("draft"),
    createdByStaffId: uuid("created_by_staff_id").references(() => staff.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    check("banners_window", sql`${t.endsAt} IS NULL OR ${t.endsAt} > ${t.startsAt}`),
    check("banners_has_placement", sql`cardinality(${t.placements}) > 0`),
    index("banners_status_window_idx").on(t.status, t.startsAt),
  ],
);

// ---------- settings history (guardrail 2) ----------

export const settingsHistory = pgTable(
  "settings_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: text("key").notNull(),
    oldValue: jsonb("old_value"),
    newValue: jsonb("new_value").notNull(),
    staffId: uuid("staff_id").references(() => staff.id, { onDelete: "set null" }),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("settings_history_key_changed_idx").on(t.key, t.changedAt)],
);

// ---------- payments (module only; unused until online payment is switched on) ----------

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    provider: text("provider").notNull(),
    amountCents: integer("amount_cents").notNull(),
    status: text("status").notNull(),
    providerRef: text("provider_ref"),
    ...timestamps,
  },
  (t) => [check("payments_amount_nonneg", sql`${t.amountCents} >= 0`), index("payments_order_id_idx").on(t.orderId)],
);
