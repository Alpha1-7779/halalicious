import { describe, expect, it } from "vitest";
import { envInt } from "./env";

describe("envInt", () => {
  it("uses the fallback for missing, blank or invalid values", () => {
    expect(envInt(undefined, 5)).toBe(5);
    expect(envInt("", 5)).toBe(5);
    expect(envInt("   ", 5)).toBe(5);
    expect(envInt("abc", 5)).toBe(5);
  });

  it("parses valid numbers and drops fractions", () => {
    expect(envInt("12", 5)).toBe(12);
    expect(envInt(" 7 ", 5)).toBe(7);
    expect(envInt("3.9", 5)).toBe(3);
  });

  it("raises values below the minimum", () => {
    expect(envInt("0", 5, 1)).toBe(1);
    expect(envInt("-4", 5, 1)).toBe(1);
  });

  it("allows an explicit 0 when the minimum is 0", () => {
    expect(envInt("0", 10_000, 0)).toBe(0);
  });
});
