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

/** Slot length, lead time, booking window and per-slot limit of a location. */
export interface SlotSettings {
  slotMinutes: number;
  leadMinutes: number;
  daysAhead: number;
  maxPerSlot: number;
}

/** Weekly-hours rules (Step 2). Availability now comes from published windows (ADR-0002). */
export interface PickupSlotRules extends SlotSettings {
  weeklyHours: WeeklyHours;
}

/** One published pickup window on a date, Arizona wall-clock "HH:MM". */
export interface TimeRange {
  from: string;
  to: string;
}

export interface PickupSlot {
  startsAt: string;
  label: string;
  full: boolean;
}

interface SlotContext {
  closedDates: readonly string[];
  date: string;
  now: Date;
  /** Counts keyed by the slot's UTC ISO start time. */
  bookedCounts: Readonly<Record<string, number>>;
}

interface GenerateSlotsInput extends SlotContext {
  rules: PickupSlotRules;
}

/**
 * Slots inside one time range on a Phoenix calendar date (YYYY-MM-DD): every `slotMinutes` from `from`,
 * the last one ending by `to`, none before now + lead time, no date outside today … today + daysAhead,
 * nothing on a closed date.
 */
export function slotsForRange({
  settings,
  range,
  closedDates,
  date,
  now,
  bookedCounts,
}: SlotContext & { settings: SlotSettings; range: TimeRange }): PickupSlot[] {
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
  if (dayMs < todayMs || dayMs > todayMs + settings.daysAhead * DAY_MS) return [];

  const slotMinutes = settings.slotMinutes;
  if (slotMinutes !== 15 && slotMinutes !== 30 && slotMinutes !== 60) return [];

  const opensAt = Date.parse(`${date}T${range.from}:00-07:00`);
  const closesAt = Date.parse(`${date}T${range.to}:00-07:00`);
  if (!Number.isFinite(opensAt) || !Number.isFinite(closesAt)) return [];
  const earliest = nowMs + settings.leadMinutes * MINUTE_MS;
  const slotMs = slotMinutes * MINUTE_MS;
  const slots: PickupSlot[] = [];

  for (let start = opensAt; start + slotMs <= closesAt; start += slotMs) {
    if (start < earliest) continue;

    const startsAt = new Date(start).toISOString();
    slots.push({
      startsAt,
      label: slotLabel.format(start),
      full: settings.maxPerSlot > 0 && (bookedCounts[startsAt] ?? 0) >= settings.maxPerSlot,
    });
  }

  return slots;
}

/** Slots for a date from its published windows (ADR-0002), in time order, without duplicates. */
export function slotsForWindows({
  settings,
  windows,
  ...context
}: SlotContext & { settings: SlotSettings; windows: readonly TimeRange[] }): PickupSlot[] {
  const byStart = new Map<string, PickupSlot>();
  for (const range of windows) {
    for (const slot of slotsForRange({ ...context, settings, range })) byStart.set(slot.startsAt, slot);
  }
  return [...byStart.values()].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/** Generate full-length slots for a Phoenix calendar date from weekly hours (Step 2 rules). */
export function generateSlots({ rules, ...context }: GenerateSlotsInput): PickupSlot[] {
  const day = new Date(`${context.date}T00:00:00.000Z`);
  if (!Number.isFinite(day.getTime())) return [];
  const hours = rules.weeklyHours[WEEKDAYS[day.getUTCDay()]!];
  if (!hours.open) return [];
  return slotsForRange({ ...context, settings: rules, range: hours });
}
