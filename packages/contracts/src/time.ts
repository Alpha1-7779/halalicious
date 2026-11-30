// Calendar helpers for Arizona time. Phoenix is UTC−7 all year (no daylight saving),
// so a fixed offset is exact.

import { z } from "zod";

const PHOENIX_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A calendar date, `YYYY-MM-DD`. */
export const IsoDate = z.iso.date();
export type IsoDate = z.infer<typeof IsoDate>;

/** The Phoenix calendar date of an instant: 2026-12-01T06:59Z -> "2026-11-30". */
export function phoenixDate(instant: Date): IsoDate {
  return new Date(instant.getTime() - PHOENIX_OFFSET_MS).toISOString().slice(0, 10);
}

/** Adds whole days to a `YYYY-MM-DD` date. */
export function addDays(date: IsoDate, days: number): IsoDate {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}
