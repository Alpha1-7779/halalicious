import { describe, expect, it } from "vitest";
import { formatUsd, MetaResponse } from "./index";

describe("formatUsd", () => {
  it("formats cents as US dollars", () => {
    expect(formatUsd(1250)).toBe("$12.50");
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsd(123456)).toBe("$1,234.56");
  });
});

describe("MetaResponse", () => {
  it("rejects a response missing fields", () => {
    expect(MetaResponse.safeParse({ name: "api" }).success).toBe(false);
  });
});
