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
  /** An active special on a product carried here. Older API responses default to false. */
  hasSpecials: z.boolean().default(false),
  /**
   * Next published pickup (ADR-0002): the first open slot and the window it is in. null = nothing
   * published in the booking window (the storefront then says "Pickup times: set in admin").
   */
  nextPickup: z
    .object({
      date: IsoDate,
      /** The window's hours, Arizona time. */
      from: HhMm,
      to: HhMm,
      /** First open slot, UTC ISO instant, and its Arizona label ("10:30 AM"). */
      startsAt: z.iso.datetime(),
      label: z.string(),
    })
    .nullable(),
  /**
   * @deprecated Use `nextPickup`. Today's published hours (earliest start to latest end); null = nothing
   * published today. Removed once the storefront pages switch (Step 2b B5/B6).
   */
  todayHours: z.object({ from: HhMm, to: HhMm }).nullable(),
  /** @deprecated Use `nextPickup` (same date and hours, plus the first slot). */
  nextOpenDay: z.object({ date: IsoDate, from: HhMm, to: HhMm }).nullable(),
});
export type LocationSummary = z.infer<typeof LocationSummary>;

export const ClosedDate = z.object({ date: IsoDate, reason: z.string().nullable() });
export type ClosedDate = z.infer<typeof ClosedDate>;

export const LocationDetail = LocationSummary.extend({
  /** @deprecated Weekly hours no longer decide availability (ADR-0002); use `/pickup-days`. */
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

/** One day in a location's booking window, for the "Pickup day" picker. */
export const PickupDay = z.object({
  date: IsoDate,
  /** Arizona label, e.g. "Sat, Dec 6". */
  label: z.string(),
  /** false = "Not available": nothing published, closed, or every slot already past the lead time / full. */
  available: z.boolean(),
  /** Published windows on that day (empty when nothing is published or the day is closed). */
  windows: z.array(z.object({ from: HhMm, to: HhMm })),
});
export type PickupDay = z.infer<typeof PickupDay>;

/** Today through today + daysAhead, in order, available or not. */
export const PickupDaysResponse = z.object({
  locationId: LocationId,
  days: z.array(PickupDay),
});
export type PickupDaysResponse = z.infer<typeof PickupDaysResponse>;

/** Open slots only: full slots are left out. Empty for closed, unpublished or out-of-window days. */
export const SlotsResponse = z.object({
  locationId: LocationId,
  date: IsoDate,
  slots: z.array(PickupSlot),
});
export type SlotsResponse = z.infer<typeof SlotsResponse>;
