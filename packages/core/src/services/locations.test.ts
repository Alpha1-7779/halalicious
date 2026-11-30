import { describe, expect, it } from "vitest";
import type { WeeklyHours } from "../db/schema";
import { nextOpenDay, todayHours } from "./locations";

const day = (open: boolean) => ({ open, from: "10:00", to: "16:00" });
// Trucks: Saturday and Sunday only.
const weekend: WeeklyHours = {
  sun: day(true),
  mon: day(false),
  tue: day(false),
  wed: day(false),
  thu: day(false),
  fri: day(false),
  sat: day(true),
};
const rules = { weeklyHours: weekend, slotMinutes: 30, leadMinutes: 120, daysAhead: 7, maxPerSlot: 0 };

// 2026-12-05 is a Saturday. 17:00Z = 10:00 Phoenix.
const saturdayMorning = new Date("2026-12-05T17:00:00Z");

describe("todayHours", () => {
  it("returns today's hours on an open day", () => {
    expect(todayHours(rules, [], saturdayMorning)).toEqual({ from: "10:00", to: "16:00" });
  });

  it("is null on a closed weekday", () => {
    expect(todayHours(rules, [], new Date("2026-12-07T17:00:00Z"))).toBeNull(); // Monday
  });

  it("is null on a closed date", () => {
    expect(todayHours(rules, ["2026-12-05"], saturdayMorning)).toBeNull();
  });

  it("uses the Phoenix date, not the UTC date", () => {
    // 2026-12-06T03:00Z is still Saturday 20:00 in Phoenix.
    expect(todayHours(rules, [], new Date("2026-12-06T03:00:00Z"))).toEqual({ from: "10:00", to: "16:00" });
  });

  it("is null without pickup rules", () => {
    expect(todayHours(null, [], saturdayMorning)).toBeNull();
  });
});

describe("nextOpenDay", () => {
  it("is today while today still has slots", () => {
    expect(nextOpenDay(rules, [], saturdayMorning)).toEqual({ date: "2026-12-05", from: "10:00", to: "16:00" });
  });

  it("moves to the next open day once today's last slot is inside the lead time", () => {
    // Saturday 14:00 Phoenix + 120 min lead = 16:00, past the 15:30 last slot.
    expect(nextOpenDay(rules, [], new Date("2026-12-05T21:00:00Z"))?.date).toBe("2026-12-06");
  });

  it("skips closed dates", () => {
    expect(nextOpenDay(rules, ["2026-12-05", "2026-12-06"], saturdayMorning)?.date).toBe("2026-12-12");
  });

  it("is null when nothing is open inside the window", () => {
    expect(nextOpenDay({ ...rules, daysAhead: 0 }, [], new Date("2026-12-07T17:00:00Z"))).toBeNull();
    expect(nextOpenDay(null, [], saturdayMorning)).toBeNull();
  });
});
