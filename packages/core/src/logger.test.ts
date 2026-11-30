import { describe, expect, it } from "vitest";
import { safeError } from "./logger";

const SECRET = "s3cr3t-value";

describe("safeError", () => {
  it.each([
    [`connect postgres://halal:${SECRET}@db.internal:5432/app failed`],
    [`login failed password=${SECRET}`],
    [`bad header authorization: ${SECRET}`],
    [`token="${SECRET}" rejected`],
    [`upstream said Bearer ${SECRET}`],
    [`API_KEY=${SECRET}`],
  ])("redacts secrets from the message: %s", (message) => {
    const logged = JSON.stringify(safeError(new Error(message)));
    expect(logged).not.toContain(SECRET);
    expect(logged).toContain("***");
  });

  it("keeps the stack frames but not the message line of the stack", () => {
    const out = safeError(new Error(`password=${SECRET}`));
    expect(out.stack).toMatch(/^\s+at /);
    expect(out.stack).not.toContain(SECRET);
  });

  it("drops query parameters Drizzle appends to failed queries", () => {
    const err = new Error(`Failed query: insert into customers values ($1, $2)\nparams: Jane Example,+14805550101`);
    const out = safeError(err);
    expect(out.message).toBe("Failed query: insert into customers values ($1, $2)\nparams: [redacted]");
  });

  it("keeps allowlisted Postgres fields and sanitises the cause", () => {
    const pgError = Object.assign(new Error(`duplicate key password=${SECRET}`), {
      code: "23505",
      constraint: "products_plu_unique",
      detail: `Key (email)=(${SECRET}@example.com) already exists.`,
    });
    const out = safeError(new Error("Failed query", { cause: pgError }));
    expect(out.cause).toMatchObject({ code: "23505", constraint: "products_plu_unique" });
    expect(JSON.stringify(out)).not.toContain(SECRET); // `detail` is not allowlisted
  });

  it("handles thrown non-Error values without logging them", () => {
    expect(safeError(`password=${SECRET}`)).toEqual({ type: "string", message: "non-Error value thrown" });
  });
});
