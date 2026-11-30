import { describe, expect, it } from "vitest";
import { generateSlots, type PickupSlotRules } from "./slots";

const date = "2026-07-13"; // Monday in Phoenix, during DST elsewhere.
const closed = { open: false, from: "00:00", to: "00:00" };
const open = { open: true, from: "10:00", to: "19:00" };
const rules: PickupSlotRules = {
  weeklyHours: { sun: closed, mon: open, tue: open, wed: open, thu: open, fri: open, sat: open },
  slotMinutes: 30,
  leadMinutes: 120,
  daysAhead: 7,
  maxPerSlot: 0,
};
const input = {
  rules,
  closedDates: [],
  date,
  now: new Date("2026-07-13T21:10:00.000Z"), // 2:10 PM in Phoenix
  bookedCounts: {},
};

describe("generateSlots", () => {
  it("applies Mesa lead time and leaves room for the last full slot", () => {
    const slots = generateSlots(input);

    expect(slots[0]).toEqual({ startsAt: "2026-07-13T23:30:00.000Z", label: "4:30 PM", full: false });
    expect(slots.at(-1)).toEqual({ startsAt: "2026-07-14T01:30:00.000Z", label: "6:30 PM", full: false });
    expect(slots).toHaveLength(5);
  });

  it("includes a slot exactly at the lead cutoff", () => {
    const slots = generateSlots({ ...input, now: new Date("2026-07-13T21:30:00.000Z") });

    expect(slots[0]?.label).toBe("4:30 PM");
  });

  it("applies lead time across Phoenix midnight", () => {
    const slots = generateSlots({
      ...input,
      date: "2026-07-14",
      now: new Date("2026-07-14T06:45:00.000Z"),
      rules: { ...rules, leadMinutes: 660 },
    });

    expect(slots[0]?.label).toBe("11:00 AM");
  });

  it("counts days ahead from the Phoenix date, even after UTC midnight", () => {
    const evening = { ...input, now: new Date("2026-07-14T02:00:00.000Z") };

    expect(generateSlots({ ...evening, date: "2026-07-20" })).toHaveLength(18);
    expect(generateSlots({ ...evening, date: "2026-07-21" })).toEqual([]);
    expect(generateSlots({ ...evening, date: "2026-07-11" })).toEqual([]);
  });

  it("accepts today's slots with a zero-day window", () => {
    const todayOnly = { ...input, rules: { ...rules, daysAhead: 0 } };

    expect(generateSlots(todayOnly)).toHaveLength(5);
    expect(generateSlots({ ...todayOnly, date: "2026-07-14" })).toEqual([]);
  });

  it("returns no slots on an explicitly closed date", () => {
    expect(generateSlots({ ...input, closedDates: [date] })).toEqual([]);
  });

  it("returns no slots on a closed weekday", () => {
    expect(generateSlots({ ...input, date: "2026-07-19" })).toEqual([]);
  });

  it("returns no slots for an invalid calendar date", () => {
    expect(generateSlots({ ...input, date: "2026-07-32" })).toEqual([]);
  });

  it.each([
    { slotMinutes: 15, count: 36, second: "10:15 AM", last: "6:45 PM" },
    { slotMinutes: 30, count: 18, second: "10:30 AM", last: "6:30 PM" },
    { slotMinutes: 60, count: 9, second: "11:00 AM", last: "6:00 PM" },
  ])("uses $slotMinutes-minute intervals", ({ slotMinutes, count, second, last }) => {
    const slots = generateSlots({
      ...input,
      date: "2026-07-14",
      rules: { ...rules, slotMinutes },
    });

    expect(slots).toHaveLength(count);
    expect(slots[1]?.label).toBe(second);
    expect(slots.at(-1)?.label).toBe(last);
  });

  it("omits a partial interval at closing time", () => {
    const slots = generateSlots({
      ...input,
      rules: {
        ...rules,
        leadMinutes: 0,
        weeklyHours: { ...rules.weeklyHours, mon: { open: true, from: "14:10", to: "15:15" } },
      },
    });

    expect(slots.map(({ label }) => label)).toEqual(["2:10 PM", "2:40 PM"]);
  });

  it("marks slots at or above capacity as full and defaults missing counts to zero", () => {
    const slots = generateSlots({
      ...input,
      rules: { ...rules, maxPerSlot: 2 },
      bookedCounts: {
        "2026-07-13T23:30:00.000Z": 1,
        "2026-07-14T00:00:00.000Z": 2,
        "2026-07-14T00:30:00.000Z": 3,
      },
    });

    expect(slots.map(({ full }) => full)).toEqual([false, true, true, false, false]);
  });

  it("treats zero capacity as unlimited", () => {
    const slots = generateSlots({ ...input, bookedCounts: { "2026-07-13T23:30:00.000Z": 99 } });

    expect(slots[0]?.full).toBe(false);
  });
});
