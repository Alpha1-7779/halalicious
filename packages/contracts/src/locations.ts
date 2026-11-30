import { z } from "zod";
import { IsoDate } from "./time";

/** Readable location id (slug), e.g. `mesa`, `queen-creek`. */
export const LocationId = z
  .string()
  .max(64)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "expected a location id like mesa or queen-creek");
export type LocationId = z.infer<typeof LocationId>;

export const LocationKind = z.enum(["storefront", "truck"]);
export type LocationKind = z.infer<typeof LocationKind>;

const HhMm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "expected HH:MM");

/** Opening hours for one weekday in Arizona time. */
export const DayHours = z.object({ open: z.boolean(), from: HhMm, to: HhMm });
export type DayHours = z.infer<typeof DayHours>;

export const WeeklyHours = z.object({
  sun: DayHours,
  mon: DayHours,
  tue: DayHours,
  wed: DayHours,
  thu: DayHours,
  fri: DayHours,
  sat: DayHours,
});
export type WeeklyHours = z.infer<typeof WeeklyHours>;

export const LocationSummary = z.object({
  id: LocationId,
  kind: LocationKind,
  name: z.string(),
  address: z.string(),
  city: z.string(),
  state: z.string(),
  zip: z.string(),
  mapUrl: z.string().nullable(),
  whatsappUrl: z.string().nullable(),
  /** false = sample address still to be confirmed by the owner. */
  confirmed: z.boolean(),
  /** Today's hours in Arizona time; null = closed today. */
  todayHours: z.object({ from: HhMm, to: HhMm }).nullable(),
  /** First day (today included) that still has an open pickup slot; null = none in the window. */
  nextOpenDay: z.object({ date: IsoDate, from: HhMm, to: HhMm }).nullable(),
});
export type LocationSummary = z.infer<typeof LocationSummary>;

export const ClosedDate = z.object({ date: IsoDate, reason: z.string().nullable() });
export type ClosedDate = z.infer<typeof ClosedDate>;

export const LocationDetail = LocationSummary.extend({
  weeklyHours: WeeklyHours,
  slotMinutes: z.number().int(),
  daysAhead: z.number().int(),
  /** Closed dates from today through today + daysAhead. */
  closedDates: z.array(ClosedDate),
});
export type LocationDetail = z.infer<typeof LocationDetail>;

export const ListLocationsResponse = z.object({ locations: z.array(LocationSummary) });
export type ListLocationsResponse = z.infer<typeof ListLocationsResponse>;

export const LocationParams = z.object({ id: LocationId });
export type LocationParams = z.infer<typeof LocationParams>;

export const SlotsQuery = z.object({ date: IsoDate });
export type SlotsQuery = z.infer<typeof SlotsQuery>;

export const PickupSlot = z.object({
  /** Slot start as a UTC ISO instant. */
  startsAt: z.iso.datetime(),
  /** Arizona time, e.g. "10:30 AM". */
  label: z.string(),
});
export type PickupSlot = z.infer<typeof PickupSlot>;

/** Open slots only: full slots are left out. Empty for closed or out-of-window days. */
export const SlotsResponse = z.object({
  locationId: LocationId,
  date: IsoDate,
  slots: z.array(PickupSlot),
});
export type SlotsResponse = z.infer<typeof SlotsResponse>;
