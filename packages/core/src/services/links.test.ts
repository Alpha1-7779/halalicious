import { describe, expect, it } from "vitest";
import { hashToken, MissingLinkSecretError, statusToken, tokensEqual } from "./links";

const secret = "test-secret-that-is-at-least-32-characters";
const orderId = "0b6c3a52-7f0e-4d3c-9a43-2f6f9d1e5a10";

describe("statusToken", () => {
  it("is deterministic per order and secret, and URL-safe", () => {
    const t = statusToken(orderId, secret);
    expect(t).toBe(statusToken(orderId, secret));
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("differs for another order or another secret", () => {
    const t = statusToken(orderId, secret);
    expect(statusToken("1b6c3a52-7f0e-4d3c-9a43-2f6f9d1e5a10", secret)).not.toBe(t);
    expect(statusToken(orderId, `${secret}-rotated`)).not.toBe(t);
  });

  it("refuses a missing or short secret", () => {
    expect(() => statusToken(orderId, undefined)).toThrow(MissingLinkSecretError);
    expect(() => statusToken(orderId, "short")).toThrow(MissingLinkSecretError);
  });
});

describe("hashToken and tokensEqual", () => {
  it("hashes to 64 hex chars and compares equal hashes only", () => {
    const h = hashToken("abc");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(tokensEqual(h, hashToken("abc"))).toBe(true);
    expect(tokensEqual(h, hashToken("abd"))).toBe(false);
    expect(tokensEqual(h, "short")).toBe(false);
  });
});
