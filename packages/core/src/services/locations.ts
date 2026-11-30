// Locations: visibility (spec rule 4), today's hours, next open day and pickup slots (rule 5).

import {
  addDays,
  phoenixDate,
  type ClosedDate,
  type IsoDate,
  type LocationDetail,
  type LocationSummary,
  type PickupSlot,
} from "@halalicious/contracts";
import { and, asc, eq, gte, inArray, isNull, lte, type SQL } from "drizzle-orm";
import { getDb, type DbOrTx } from "../db/client";
import { locationClosedDates, locationPickupRules, locations, WEEKDAYS, type WeeklyHours } from "../db/schema";
import { LocationNotFoundError } from "./errors";
import { generateSlots, type PickupSlotRules } from "./slots";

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

const weekdayOf = (date: IsoDate) => WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]!;

type LocationRow = typeof locations.$inferSelect;
type RulesRow = typeof locationPickupRules.$inferSelect;

/** Today's opening hours, or null when closed today (closed weekday, closed date or no rules). */
export function todayHours(
  rules: Pick<RulesRow, "weeklyHours"> | null,
  closedDates: readonly IsoDate[],
  now: Date,
): LocationSummary["todayHours"] {
  const today = phoenixDate(now);
  const hours = rules?.weeklyHours[weekdayOf(today)];
  if (!hours?.open || closedDates.includes(today)) return null;
  return { from: hours.from, to: hours.to };
}

/** First day from today through today + daysAhead that still has an open slot. */
export function nextOpenDay(
  rules: PickupSlotRules | null,
  closedDates: readonly IsoDate[],
  now: Date,
): LocationSummary["nextOpenDay"] {
  if (!rules) return null;
  const today = phoenixDate(now);
  for (let d = 0; d <= rules.daysAhead; d++) {
    const date = addDays(today, d);
    const slots = generateSlots({ rules, closedDates, date, now, bookedCounts: {} });
    if (slots.some((s) => !s.full)) {
      const hours = rules.weeklyHours[weekdayOf(date)];
      return { date, from: hours.from, to: hours.to };
    }
  }
  return null;
}

function toSummary(loc: LocationRow, rules: RulesRow | null, closed: readonly IsoDate[], now: Date): LocationSummary {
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
    todayHours: todayHours(rules, closed, now),
    nextOpenDay: nextOpenDay(rules, closed, now),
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

/** Visible locations in sort order, with today's hours and next open day. */
export async function listLocations({ db = getDb(), now = new Date() }: ServiceOptions = {}): Promise<LocationSummary[]> {
  const rows = await selectLocations(db, visibleLocation);
  const maxDaysAhead = Math.max(0, ...rows.map((r) => r.rules?.daysAhead ?? 0));
  const closed = await closedDatesFor(db, rows.map((r) => r.location.id), now, maxDaysAhead);
  return rows.map(({ location, rules }) =>
    toSummary(location, rules, (closed.get(location.id) ?? []).map((c) => c.date), now),
  );
}

/** One visible location with weekly hours and closed dates in its booking window. */
export async function getLocation(locationId: string, opts: ServiceOptions = {}): Promise<LocationDetail> {
  const { db = getDb(), now = new Date() } = opts;
  const { location, rules } = await requireVisibleLocation(locationId, { db });
  const daysAhead = rules?.daysAhead ?? 0;
  const closed = (await closedDatesFor(db, [location.id], now, daysAhead)).get(location.id) ?? [];
  return {
    ...toSummary(location, rules, closed.map((c) => c.date), now),
    weeklyHours: rules?.weeklyHours ?? CLOSED_WEEK,
    slotMinutes: rules?.slotMinutes ?? 30,
    daysAhead,
    closedDates: closed,
  };
}

/** Open pickup slots for one Phoenix calendar day. Empty when closed or outside the window. */
export async function getLocationSlots(
  locationId: string,
  date: IsoDate,
  opts: ServiceOptions = {},
): Promise<PickupSlot[]> {
  const { db = getDb(), now = new Date() } = opts;
  const { location, rules } = await requireVisibleLocation(locationId, { db });
  if (!rules) return [];
  const closed = await db
    .select({ date: locationClosedDates.date })
    .from(locationClosedDates)
    .where(and(eq(locationClosedDates.locationId, location.id), eq(locationClosedDates.date, date)));
  // Booked counts arrive with orders in Step 3; until then no slot is full.
  return generateSlots({ rules, closedDates: closed.map((c) => c.date), date, now, bookedCounts: {} })
    .filter((s) => !s.full)
    .map(({ startsAt, label }) => ({ startsAt, label }));
}
