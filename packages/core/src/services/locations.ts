// Locations: visibility (spec rule 4) and pickup availability. Availability comes only from
// owner-published pickup windows (ADR-0002); weekly hours are kept for display compatibility.

import {
  addDays,
  phoenixDate,
  type ClosedDate,
  type IsoDate,
  type LocationDetail,
  type LocationSummary,
  type PickupDay,
  type PickupSlot,
} from "@halalicious/contracts";
import { and, asc, count, eq, gte, inArray, isNotNull, isNull, lt, lte, type SQL } from "drizzle-orm";
import { getDb, type DbOrTx } from "../db/client";
import {
  categories,
  locationClosedDates,
  locationPickupRules,
  locationProducts,
  locations,
  orders,
  pickupWindows,
  products,
  WEEKDAYS,
  type WeeklyHours,
} from "../db/schema";
import { isSpecialActive } from "./catalog-pricing";
import { LocationNotFoundError, SlotClosedError } from "./errors";
import { slotsForWindows, type SlotSettings, type TimeRange } from "./slots";

export interface ServiceOptions {
  db?: DbOrTx;
  now?: Date;
}

/** Hidden or soft-deleted locations are never shown. */
export const visibleLocation: SQL = and(eq(locations.hidden, false), isNull(locations.deletedAt))!;

/** A location with no pickup rules row is treated as closed every day. */
const CLOSED_WEEK: WeeklyHours = Object.fromEntries(
  WEEKDAYS.map((d) => [d, { open: false, from: "00:00", to: "00:00" }]),
) as WeeklyHours;

/** Published windows of one location, by Arizona date, each date's windows in start order. */
export type WindowsByDate = ReadonlyMap<IsoDate, readonly TimeRange[]>;

type LocationRow = typeof locations.$inferSelect;
type RulesRow = typeof locationPickupRules.$inferSelect;

const dayLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
/** "2026-12-06" -> "Sun, Dec 6" (the date is already an Arizona calendar date). */
const formatDay = (date: IsoDate) => dayLabel.format(new Date(`${date}T00:00:00Z`));

/** Orders per slot start (UTC ISO), counting only orders that take a place (Rule 7). */
export type BookedCounts = Readonly<Record<string, number>>;

/** Statuses that take a place in a slot for `max_per_slot` (Rule 7). */
const SLOT_TAKING_STATUSES = ["pending", "confirmed", "ready"] as const;

/** Open slots on one date: published windows, minus closed dates, lead time and full slots. */
function openSlots(
  settings: SlotSettings,
  windows: WindowsByDate,
  closedDates: readonly IsoDate[],
  date: IsoDate,
  now: Date,
  bookedCounts: BookedCounts = {},
): PickupSlot[] {
  return slotsForWindows({ settings, windows: windows.get(date) ?? [], closedDates, date, now, bookedCounts })
    .filter((s) => !s.full)
    .map(({ startsAt, label }) => ({ startsAt, label }));
}

/** The window on `date` that contains the slot starting at `startsAt`. */
function windowOf(windows: readonly TimeRange[], date: IsoDate, startsAt: string): TimeRange | undefined {
  const t = Date.parse(startsAt);
  return windows.find((w) => Date.parse(`${date}T${w.from}:00-07:00`) <= t && t < Date.parse(`${date}T${w.to}:00-07:00`));
}

/** First open slot from today through today + daysAhead, with its window; null = nothing published. */
export function nextPickup(
  settings: SlotSettings | null,
  windows: WindowsByDate,
  closedDates: readonly IsoDate[],
  now: Date,
  bookedCounts: BookedCounts = {},
): LocationSummary["nextPickup"] {
  if (!settings) return null;
  const today = phoenixDate(now);
  for (let d = 0; d <= settings.daysAhead; d++) {
    const date = addDays(today, d);
    const [first] = openSlots(settings, windows, closedDates, date, now, bookedCounts);
    if (!first) continue;
    const window = windowOf(windows.get(date) ?? [], date, first.startsAt);
    if (window) return { date, from: window.from, to: window.to, startsAt: first.startsAt, label: first.label };
  }
  return null;
}

/** Today's published hours (earliest start to latest end); null when nothing is published or closed today. */
export function todayHours(windows: WindowsByDate, closedDates: readonly IsoDate[], now: Date): LocationSummary["todayHours"] {
  const today = phoenixDate(now);
  const list = windows.get(today) ?? [];
  if (!list.length || closedDates.includes(today)) return null;
  return { from: list[0]!.from, to: list.reduce((max, w) => (w.to > max ? w.to : max), list[0]!.to) };
}

/** Today through today + daysAhead for the "Pickup day" picker; unpublished days are "Not available". */
export function pickupDays(
  settings: SlotSettings | null,
  windows: WindowsByDate,
  closedDates: readonly IsoDate[],
  now: Date,
  bookedCounts: BookedCounts = {},
): PickupDay[] {
  const today = phoenixDate(now);
  const days = settings?.daysAhead ?? 0;
  return Array.from({ length: days + 1 }, (_, d) => {
    const date = addDays(today, d);
    const closed = closedDates.includes(date);
    return {
      date,
      label: formatDay(date),
      available: !!settings && openSlots(settings, windows, closedDates, date, now, bookedCounts).length > 0,
      windows: closed ? [] : [...(windows.get(date) ?? [])],
    };
  });
}

function toSummary(
  loc: LocationRow,
  rules: RulesRow | null,
  windows: WindowsByDate,
  closed: readonly IsoDate[],
  now: Date,
  hasSpecials: boolean,
  bookedCounts: BookedCounts = {},
): LocationSummary {
  const next = nextPickup(rules, windows, closed, now, bookedCounts);
  return {
    id: loc.id,
    kind: loc.kind,
    name: loc.name,
    address: loc.address,
    city: loc.city,
    state: loc.state,
    zip: loc.zip,
    mapUrl: loc.mapUrl,
    whatsappUrl: loc.whatsappUrl,
    confirmed: loc.confirmed,
    hasSpecials,
    nextPickup: next,
    todayHours: todayHours(windows, closed, now),
    nextOpenDay: next && { date: next.date, from: next.from, to: next.to },
  };
}

/** Closed dates from today through today + `daysAhead` for the given locations. */
async function closedDatesFor(
  db: DbOrTx,
  locationIds: string[],
  now: Date,
  daysAhead: number,
): Promise<Map<string, ClosedDate[]>> {
  const byLocation = new Map<string, ClosedDate[]>(locationIds.map((id) => [id, []]));
  if (!locationIds.length) return byLocation;
  const today = phoenixDate(now);
  const rows = await db
    .select({ locationId: locationClosedDates.locationId, date: locationClosedDates.date, reason: locationClosedDates.reason })
    .from(locationClosedDates)
    .where(
      and(
        inArray(locationClosedDates.locationId, locationIds),
        gte(locationClosedDates.date, today),
        lte(locationClosedDates.date, addDays(today, daysAhead)),
      ),
    )
    .orderBy(asc(locationClosedDates.date));
  for (const r of rows) byLocation.get(r.locationId)?.push({ date: r.date, reason: r.reason });
  return byLocation;
}

/** "10:00:00" (Postgres time) -> "10:00". */
const hhmm = (time: string) => time.slice(0, 5);

/**
 * Published windows from today through today + `daysAhead` for the given locations, in one query.
 * On a date where the owner published any window, that date's seeded sample windows are ignored, so the
 * owner's times replace the samples instead of widening them.
 */
async function windowsFor(
  db: DbOrTx,
  locationIds: string[],
  now: Date,
  daysAhead: number,
): Promise<Map<string, Map<IsoDate, TimeRange[]>>> {
  const today = phoenixDate(now);
  return windowsBetween(db, locationIds, today, addDays(today, daysAhead));
}

/** Published windows on `from` … `to` (Arizona dates), owner rows replacing that date's samples. */
async function windowsBetween(
  db: DbOrTx,
  locationIds: string[],
  from: IsoDate,
  to: IsoDate,
): Promise<Map<string, Map<IsoDate, TimeRange[]>>> {
  const byLocation = new Map<string, Map<IsoDate, TimeRange[]>>(locationIds.map((id) => [id, new Map()]));
  if (!locationIds.length) return byLocation;
  const rows = await db
    .select({
      locationId: pickupWindows.locationId,
      date: pickupWindows.date,
      startsAt: pickupWindows.startsAt,
      endsAt: pickupWindows.endsAt,
      sample: pickupWindows.sample,
    })
    .from(pickupWindows)
    .where(
      and(
        inArray(pickupWindows.locationId, locationIds),
        gte(pickupWindows.date, from),
        lte(pickupWindows.date, to),
      ),
    )
    .orderBy(asc(pickupWindows.date), asc(pickupWindows.startsAt));
  const ownerDays = new Set(rows.filter((r) => !r.sample).map((r) => `${r.locationId}|${r.date}`));
  for (const r of rows) {
    if (r.sample && ownerDays.has(`${r.locationId}|${r.date}`)) continue;
    const byDate = byLocation.get(r.locationId)!;
    const list = byDate.get(r.date) ?? [];
    list.push({ from: hhmm(r.startsAt), to: hhmm(r.endsAt) });
    byDate.set(r.date, list);
  }
  return byLocation;
}

async function selectLocations(db: DbOrTx, where: SQL) {
  return db
    .select({ location: locations, rules: locationPickupRules })
    .from(locations)
    .leftJoin(locationPickupRules, eq(locationPickupRules.locationId, locations.id))
    .where(where)
    .orderBy(asc(locations.sort), asc(locations.name));
}

/** Throws LocationNotFoundError unless the location exists and is visible. */
export async function requireVisibleLocation(locationId: string, { db = getDb() }: ServiceOptions = {}) {
  const [row] = await selectLocations(db, and(eq(locations.id, locationId), visibleLocation)!);
  if (!row) throw new LocationNotFoundError(locationId);
  return row;
}

/**
 * Orders per slot from today through today + `daysAhead`, for locations that limit orders per slot
 * (`max_per_slot` > 0). Other locations get no entry: their slots are never full.
 */
async function bookedCountsFor(
  db: DbOrTx,
  limited: string[],
  now: Date,
  daysAhead: number,
): Promise<Map<string, Record<string, number>>> {
  const byLocation = new Map<string, Record<string, number>>(limited.map((id) => [id, {}]));
  if (!limited.length) return byLocation;
  const today = phoenixDate(now);
  const rows = await db
    .select({ locationId: orders.locationId, slot: orders.requestedSlotAt, n: count() })
    .from(orders)
    .where(
      and(
        inArray(orders.locationId, limited),
        inArray(orders.status, [...SLOT_TAKING_STATUSES]),
        gte(orders.requestedSlotAt, new Date(`${today}T00:00:00-07:00`)),
        lt(orders.requestedSlotAt, new Date(`${addDays(today, daysAhead + 1)}T00:00:00-07:00`)),
      ),
    )
    .groupBy(orders.locationId, orders.requestedSlotAt);
  for (const r of rows) {
    if (r.slot) byLocation.get(r.locationId)![r.slot.toISOString()] = r.n;
  }
  return byLocation;
}

const limitsSlots = (rules: RulesRow | null): rules is RulesRow => !!rules && rules.maxPerSlot > 0;

/** A visible location with its pickup windows, closed dates and booked slots over its booking window. */
async function loadAvailability(locationId: string, db: DbOrTx, now: Date) {
  const { location, rules } = await requireVisibleLocation(locationId, { db });
  const daysAhead = rules?.daysAhead ?? 0;
  // One query at a time: this also runs inside the order transaction, which has a single connection.
  const closed = await closedDatesFor(db, [location.id], now, daysAhead);
  const windows = await windowsFor(db, [location.id], now, daysAhead);
  const booked = await bookedCountsFor(db, limitsSlots(rules) ? [location.id] : [], now, daysAhead);
  return {
    location,
    rules,
    closed: closed.get(location.id) ?? [],
    windows: windows.get(location.id) ?? new Map(),
    booked: booked.get(location.id) ?? {},
  };
}

/** Locations with an active menu special, looked up together without loading their catalogs. */
async function locationsWithSpecials(db: DbOrTx, locationIds: string[], now: Date): Promise<Set<string>> {
  if (!locationIds.length) return new Set();
  const candidates = await db
    .select({
      locationId: locationProducts.locationId,
      priceCents: products.priceCents,
      specialPriceCents: products.specialPriceCents,
      specialStartsAt: products.specialStartsAt,
      specialEndsAt: products.specialEndsAt,
    })
    .from(locationProducts)
    .innerJoin(products, eq(locationProducts.productId, products.id))
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .where(and(
      inArray(locationProducts.locationId, locationIds),
      eq(locationProducts.active, true),
      eq(products.active, true),
      eq(categories.active, true),
      isNotNull(products.specialPriceCents),
    ));
  return new Set(candidates.filter((row) => isSpecialActive(row, now)).map(({ locationId }) => locationId));
}

/** Visible locations in sort order with their next published pickup and active specials flag. */
export async function listLocations({ db = getDb(), now = new Date() }: ServiceOptions = {}): Promise<LocationSummary[]> {
  const rows = await selectLocations(db, visibleLocation);
  const ids = rows.map((r) => r.location.id);
  const maxDaysAhead = Math.max(0, ...rows.map((r) => r.rules?.daysAhead ?? 0));
  const limited = rows.filter((r) => limitsSlots(r.rules)).map((r) => r.location.id);
  const [closed, windows, specials, booked] = await Promise.all([
    closedDatesFor(db, ids, now, maxDaysAhead),
    windowsFor(db, ids, now, maxDaysAhead),
    locationsWithSpecials(db, ids, now),
    bookedCountsFor(db, limited, now, maxDaysAhead),
  ]);
  return rows.map(({ location, rules }) =>
    toSummary(
      location,
      rules,
      windows.get(location.id)!,
      (closed.get(location.id) ?? []).map((c) => c.date),
      now,
      specials.has(location.id),
      booked.get(location.id),
    ),
  );
}

/** One visible location with its closed dates in the booking window. */
export async function getLocation(locationId: string, opts: ServiceOptions = {}): Promise<LocationDetail> {
  const { db = getDb(), now = new Date() } = opts;
  const { location, rules, closed, windows, booked } = await loadAvailability(locationId, db, now);
  const specials = await locationsWithSpecials(db, [location.id], now);
  return {
    ...toSummary(location, rules, windows, closed.map((c) => c.date), now, specials.has(location.id), booked),
    weeklyHours: rules?.weeklyHours ?? CLOSED_WEEK,
    slotMinutes: rules?.slotMinutes ?? 30,
    daysAhead: rules?.daysAhead ?? 0,
    closedDates: closed,
  };
}

/** Today through today + daysAhead, each day available or "Not available", with its published windows. */
export async function getPickupDays(locationId: string, opts: ServiceOptions = {}): Promise<PickupDay[]> {
  const { db = getDb(), now = new Date() } = opts;
  const { rules, closed, windows, booked } = await loadAvailability(locationId, db, now);
  return pickupDays(rules, windows, closed.map((c) => c.date), now, booked);
}

/** Open pickup slots for one Phoenix calendar day. Empty when unpublished, closed or outside the window. */
export async function getLocationSlots(
  locationId: string,
  date: IsoDate,
  opts: ServiceOptions = {},
): Promise<PickupSlot[]> {
  const { db = getDb(), now = new Date() } = opts;
  const { rules, closed, windows, booked } = await loadAvailability(locationId, db, now);
  if (!rules) return [];
  return openSlots(rules, windows, closed.map((c) => c.date), date, now, booked);
}

/**
 * Checks, inside the order's transaction, that `slotStartsAt` is an open slot of the visible location right
 * now (Rule 7): published, after the cut-off, inside days_ahead, not closed, not full. Callers lock the slot
 * first (see orders.ts) so two orders cannot both take its last place. Returns the location and the slot
 * (start as UTC ISO). Throws LocationNotFoundError for a hidden or unknown location.
 */
export async function assertSlotOpen(
  db: DbOrTx,
  locationId: string,
  slotStartsAt: string,
  now: Date,
): Promise<{ location: LocationRow; slot: { startsAt: string; label: string } }> {
  const t = Date.parse(slotStartsAt);
  if (!Number.isFinite(t)) throw new SlotClosedError();
  const startsAt = new Date(t).toISOString();
  const { location, rules, closed, windows, booked } = await loadAvailability(locationId, db, now);
  if (!rules) throw new SlotClosedError();
  const slot = openSlots(rules, windows, closed.map((c) => c.date), phoenixDate(new Date(t)), now, booked).find(
    (s) => s.startsAt === startsAt,
  );
  if (!slot) throw new SlotClosedError();
  return { location, slot: { startsAt: slot.startsAt, label: slot.label } };
}

/**
 * True when `at` is a time the location offers pickup right now: inside a window it currently publishes on that
 * Arizona date, and the date is not closed. Used when the owner confirms (the default or a moved pickup time).
 */
export async function isPickupTimeOpen(db: DbOrTx, locationId: string, at: Date): Promise<boolean> {
  const date = phoenixDate(at);
  const [closed] = await db
    .select({ date: locationClosedDates.date })
    .from(locationClosedDates)
    .where(and(eq(locationClosedDates.locationId, locationId), eq(locationClosedDates.date, date)));
  if (closed) return false;
  const windows = (await windowsBetween(db, [locationId], date, date)).get(locationId)?.get(date) ?? [];
  const t = at.getTime();
  return windows.some((w) => Date.parse(`${date}T${w.from}:00-07:00`) <= t && t < Date.parse(`${date}T${w.to}:00-07:00`));
}
