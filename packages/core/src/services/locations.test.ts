import { describe, expect, it } from "vitest";
import { nextPickup, pickupDays, todayHours, type WindowsByDate } from "./locations";
import { slotsForWindows } from "./slots";

const settings = { slotMinutes: 30, leadMinutes: 120, daysAhead: 7, maxPerSlot: 0 };
// The owner published Chandler for Saturday Dec 5 and Sunday Dec 6 only.
const windows: WindowsByDate = new Map([
  ["2026-12-05", [{ from: "10:00", to: "16:00" }]],
  ["2026-12-06", [{ from: "10:00", to: "16:00" }]],
]);

// 2026-12-05 is a Saturday. 17:00Z = 10:00 Arizona.
const saturdayMorning = new Date("2026-12-05T17:00:00Z");

describe("slotsForWindows", () => {
  it("joins several windows on one day in time order", () => {
    const slots = slotsForWindows({
      settings: { ...settings, leadMinutes: 0 },
      windows: [
        { from: "14:00", to: "15:00" },
        { from: "09:00", to: "10:00" },
      ],
      closedDates: [],
      date: "2026-12-07",
      now: saturdayMorning,
      bookedCounts: {},
    });
    expect(slots.map((s) => s.label)).toEqual(["9:00 AM", "9:30 AM", "2:00 PM", "2:30 PM"]);
  });

  it("does not repeat a slot when windows overlap", () => {
    const slots = slotsForWindows({
      settings: { ...settings, leadMinutes: 0 },
      windows: [
        { from: "09:00", to: "10:00" },
        { from: "09:30", to: "10:30" },
      ],
      closedDates: [],
      date: "2026-12-07",
      now: saturdayMorning,
      bookedCounts: {},
    });
    expect(slots.map((s) => s.label)).toEqual(["9:00 AM", "9:30 AM", "10:00 AM"]);
  });

  it("gives nothing on a closed date even when a window is published", () => {
    expect(
      slotsForWindows({ settings, windows: [{ from: "10:00", to: "16:00" }], closedDates: ["2026-12-06"], date: "2026-12-06", now: saturdayMorning, bookedCounts: {} }),
    ).toEqual([]);
  });
});

describe("nextPickup", () => {
  it("is today's first slot after the lead time", () => {
    expect(nextPickup(settings, windows, [], saturdayMorning)).toEqual({
      date: "2026-12-05",
      from: "10:00",
      to: "16:00",
      startsAt: "2026-12-05T19:00:00.000Z",
      label: "12:00 PM",
    });
  });

  it("moves to the next published day once today's slots are inside the lead time", () => {
    // Saturday 14:00 Arizona + 120 min lead = 16:00, past the 15:30 last slot.
    expect(nextPickup(settings, windows, [], new Date("2026-12-05T21:00:00Z"))?.date).toBe("2026-12-06");
  });

  it("skips a published day that is closed", () => {
    expect(nextPickup(settings, windows, ["2026-12-05"], saturdayMorning)?.date).toBe("2026-12-06");
  });

  it("is null when nothing is published (\"Pickup times: set in admin\")", () => {
    expect(nextPickup(settings, new Map(), [], saturdayMorning)).toBeNull();
    expect(nextPickup(null, windows, [], saturdayMorning)).toBeNull();
  });
});

describe("todayHours", () => {
  it("spans today's published windows", () => {
    const split: WindowsByDate = new Map([["2026-12-05", [{ from: "09:00", to: "11:00" }, { from: "14:00", to: "17:00" }]]]);
    expect(todayHours(split, [], saturdayMorning)).toEqual({ from: "09:00", to: "17:00" });
  });

  it("is null when nothing is published today or today is closed", () => {
    expect(todayHours(windows, [], new Date("2026-12-07T17:00:00Z"))).toBeNull(); // Monday
    expect(todayHours(windows, ["2026-12-05"], saturdayMorning)).toBeNull();
  });

  it("uses the Arizona date, not the UTC date", () => {
    // 2026-12-06T03:00Z is still Saturday 20:00 in Arizona.
    expect(todayHours(windows, [], new Date("2026-12-06T03:00:00Z"))).toEqual({ from: "10:00", to: "16:00" });
  });
});

describe("pickupDays", () => {
  it("lists today through today + daysAhead; only published days are available", () => {
    const days = pickupDays(settings, windows, [], saturdayMorning);
    expect(days).toHaveLength(8);
    expect(days[0]).toEqual({ date: "2026-12-05", label: "Sat, Dec 5", available: true, windows: [{ from: "10:00", to: "16:00" }] });
    expect(days[1]).toMatchObject({ date: "2026-12-06", label: "Sun, Dec 6", available: true });
    expect(days[2]).toEqual({ date: "2026-12-07", label: "Mon, Dec 7", available: false, windows: [] });
  });

  it("marks today not available once every slot is inside the lead time, but still shows its window", () => {
    const [today] = pickupDays(settings, windows, [], new Date("2026-12-05T21:00:00Z"));
    expect(today).toMatchObject({ available: false, windows: [{ from: "10:00", to: "16:00" }] });
  });

  it("hides the windows of a closed day", () => {
    expect(pickupDays(settings, windows, ["2026-12-06"], saturdayMorning)[1]).toMatchObject({ available: false, windows: [] });
  });

  it("is only today, not available, for a location without pickup rules", () => {
    expect(pickupDays(null, windows, [], saturdayMorning)).toEqual([
      { date: "2026-12-05", label: "Sat, Dec 5", available: false, windows: [{ from: "10:00", to: "16:00" }] },
    ]);
  });
});
