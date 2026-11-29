import { describe, expect, it } from "vitest";
import { intervalMs } from "./interval";

describe("intervalMs", () => {
  it("falls back to 60 seconds for missing or invalid values", () => {
    expect(intervalMs(undefined)).toBe(60_000);
    expect(intervalMs("")).toBe(60_000);
    expect(intervalMs("abc")).toBe(60_000);
  });

  it("enforces a 5 second minimum", () => {
    expect(intervalMs("2")).toBe(5_000);
    expect(intervalMs("-10")).toBe(5_000);
  });

  it("uses a valid value as seconds", () => {
    expect(intervalMs("30")).toBe(30_000);
  });
});
