import { BUSINESS_TIMEZONE } from "@halalicious/contracts";
import type { Weekday, WeeklyHours } from "../db/schema";

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const satisfies readonly Weekday[];
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const PHOENIX_OFFSET_MS = 7 * 60 * MINUTE_MS;
const slotLabel = new Intl.DateTimeFormat("en-US", {
  timeZone: BUSINESS_TIMEZONE,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

export interface PickupSlotRules {
  weeklyHours: WeeklyHours;
  slotMinutes: number;
  leadMinutes: number;
  daysAhead: number;
  maxPerSlot: number;
}

export interface PickupSlot {
  startsAt: string;
  label: string;
  full: boolean;
}

interface GenerateSlotsInput {
  rules: PickupSlotRules;
  closedDates: readonly string[];
  date: string;
  now: Date;
  /** Counts keyed by the slot's UTC ISO start time. */
  bookedCounts: Readonly<Record<string, number>>;
}

/** Generate full-length slots for a Phoenix calendar date (YYYY-MM-DD). */
export function generateSlots({
  rules,
  closedDates,
  date,
  now,
  bookedCounts,
}: GenerateSlotsInput): PickupSlot[] {
  const day = new Date(`${date}T00:00:00.000Z`);
  const dayMs = day.getTime();
  const nowMs = now.getTime();
  if (
    !Number.isFinite(dayMs) ||
    day.toISOString().slice(0, 10) !== date ||
    !Number.isFinite(nowMs) ||
    closedDates.includes(date)
  ) {
    return [];
  }

  // Shift the instant to the Phoenix calendar before comparing whole days.
  const todayMs = Math.floor((nowMs - PHOENIX_OFFSET_MS) / DAY_MS) * DAY_MS;
  if (dayMs < todayMs || dayMs > todayMs + rules.daysAhead * DAY_MS) return [];

  const weekday = WEEKDAYS[day.getUTCDay()]!;
  const hours = rules.weeklyHours[weekday];
  if (!hours.open) return [];

  const slotMinutes = rules.slotMinutes;
  if (slotMinutes !== 15 && slotMinutes !== 30 && slotMinutes !== 60) return [];

  const opensAt = Date.parse(`${date}T${hours.from}:00-07:00`);
  const closesAt = Date.parse(`${date}T${hours.to}:00-07:00`);
  const earliest = nowMs + rules.leadMinutes * MINUTE_MS;
  const slotMs = slotMinutes * MINUTE_MS;
  const slots: PickupSlot[] = [];

  for (let start = opensAt; start + slotMs <= closesAt; start += slotMs) {
    if (start < earliest) continue;

    const startsAt = new Date(start).toISOString();
    slots.push({
      startsAt,
      label: slotLabel.format(start),
      full: rules.maxPerSlot > 0 && (bookedCounts[startsAt] ?? 0) >= rules.maxPerSlot,
    });
  }

  return slots;
}
