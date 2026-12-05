import pino from "pino";
import { describe, expect, it } from "vitest";
import { logger, safeError } from "./logger";

// Unlabelled personal data and a secret, in ordinary prose (no "password=" style key).
const PERSONAL = "Jane Example 12 Example Rd +14805550101 jane@example.com";
const SECRET = "s3cr3t-value";
const leaks = (value: unknown) => {
  const text = JSON.stringify(value);
  return ["Jane", "Example Rd", "4805550101", "jane@example.com", SECRET].filter((s) => text.includes(s));
};

describe("safeError", () => {
  it("never logs the message, even without a recognisable secret pattern", () => {
    const out = safeError(new Error(`order failed for ${PERSONAL}, key ${SECRET}`));
    expect(out.message).toBe("details withheld");
    expect(leaks(out)).toEqual([]);
  });

  it("never logs an unlabelled sensitive value in a nested cause", () => {
    const pgError = Object.assign(new Error(`insert failed: ${PERSONAL}`), {
      code: "23505",
      constraint: "customers_phone_unique",
      table: "customers",
      detail: `Key (phone)=(+14805550101) already exists.`,
      hint: SECRET,
    });
    const wrapped = new Error(`Failed query: insert into customers values ('${PERSONAL}')`, {
      cause: new Error(`retry gave up: ${SECRET}`, { cause: pgError }),
    });
    const out = safeError(wrapped);
    expect(leaks(out)).toEqual([]);
    // What is left still says what failed.
    expect(out.cause?.cause).toMatchObject({ code: "23505", constraint: "customers_phone_unique", table: "customers" });
  });

  it("drops diagnostic fields that are not in their expected shape", () => {
    const err = Object.assign(new Error("x"), {
      code: `bad code ${SECRET}`,
      constraint: `${PERSONAL}`,
      severity: "ERROR",
      routine: "_bt_check_unique",
    });
    const out = safeError(err);
    expect(out).toMatchObject({ severity: "ERROR", routine: "_bt_check_unique" });
    expect(out.code).toBeUndefined();
    expect(out.constraint).toBeUndefined();
    expect(leaks(out)).toEqual([]);
  });

  it("keeps Node error codes", () => {
    expect(safeError(Object.assign(new Error("x"), { code: "ECONNREFUSED" })).code).toBe("ECONNREFUSED");
  });

  it("keeps stack frames but no message lines, including multi-line messages", () => {
    const out = safeError(new Error(`first line\n${PERSONAL}\n    at ${SECRET} in prose`));
    expect(out.stack).toMatch(/^\s+at .*:\d+:\d+\)?$/m);
    expect(leaks(out)).toEqual([]);
  });

  it("does not trust a crafted error name", () => {
    const err = new Error("x");
    err.name = `Error for ${PERSONAL}`;
    expect(safeError(err).type).toBe("Error");
  });

  it("handles thrown non-Error values without logging them", () => {
    expect(safeError(`${PERSONAL} ${SECRET}`)).toEqual({ type: "NonError", message: "details withheld" });
  });
});

describe("logger err serializer", () => {
  it("passes an `err` field through safeError so the message never reaches the log line", () => {
    // pino keeps the configured serializers behind a symbol it does not type.
    const serializers = (logger as unknown as Record<symbol, { err: (err: unknown) => unknown }>)[
      pino.symbols.serializersSym
    ];
    const serialize = serializers!.err;
    const out = serialize(new Error(`order failed for ${PERSONAL}, key ${SECRET}`));
    expect(leaks(out)).toEqual([]);
    expect(out).toMatchObject({ type: "Error", message: "details withheld" });
  });
});
