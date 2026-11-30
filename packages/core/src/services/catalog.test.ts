import { describe, expect, it } from "vitest";
import { effectivePrice } from "./catalog";

const now = new Date("2026-12-05T18:00:00Z");
const hourMs = 60 * 60 * 1000;
const at = (offsetHours: number) => new Date(now.getTime() + offsetHours * hourMs);

const base = { priceCents: 549, specialPriceCents: 499, specialStartsAt: null, specialEndsAt: null };

describe("effectivePrice", () => {
  it("applies an open-ended special and keeps the regular price for the strike-through", () => {
    expect(effectivePrice(base, now)).toEqual({ priceCents: 499, regularPriceCents: 549, specialEndsAt: null });
  });

  it("applies a special inside its window and reports when it ends", () => {
    const p = { ...base, specialStartsAt: at(-24), specialEndsAt: at(24) };
    expect(effectivePrice(p, now)).toEqual({
      priceCents: 499,
      regularPriceCents: 549,
      specialEndsAt: at(24).toISOString(),
    });
  });

  it("ignores an expired special", () => {
    const p = { ...base, specialEndsAt: at(-1) };
    expect(effectivePrice(p, now)).toEqual({ priceCents: 549, regularPriceCents: null, specialEndsAt: null });
  });

  it("ignores a special that has not started", () => {
    const p = { ...base, specialStartsAt: at(1) };
    expect(effectivePrice(p, now).priceCents).toBe(549);
  });

  it("starts the special exactly at its start time", () => {
    expect(effectivePrice({ ...base, specialStartsAt: now }, now).priceCents).toBe(499);
  });

  it("ends the special exactly at its end time", () => {
    expect(effectivePrice({ ...base, specialEndsAt: now }, now).priceCents).toBe(549);
  });

  it("ignores a special that is not below the regular price", () => {
    expect(effectivePrice({ ...base, specialPriceCents: 549 }, now).regularPriceCents).toBeNull();
    expect(effectivePrice({ ...base, specialPriceCents: 600 }, now).priceCents).toBe(549);
  });

  it("keeps Ask for price as null with no strike-through", () => {
    expect(effectivePrice({ ...base, priceCents: null }, now)).toEqual({
      priceCents: null,
      regularPriceCents: null,
      specialEndsAt: null,
    });
  });

  it("uses the regular price when there is no special", () => {
    expect(effectivePrice({ ...base, specialPriceCents: null }, now).priceCents).toBe(549);
  });
});
