import { afterEach, describe, expect, it } from "vitest";
import { closeDb, getDb, pingDb } from "./client";

const saved = {
  url: process.env.DATABASE_URL,
  timeout: process.env.DATABASE_CONNECT_TIMEOUT_MS,
};

function restore(key: string, value: string | undefined) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

afterEach(async () => {
  await closeDb();
  restore("DATABASE_URL", saved.url);
  restore("DATABASE_CONNECT_TIMEOUT_MS", saved.timeout);
});

// 10.255.255.1 is non-routable: connections hang until a timeout fires.
const UNREACHABLE_URL = "postgres://user:pass@10.255.255.1:5432/db";

describe("db client", () => {
  it("pingDb gives up on an unreachable database instead of hanging", async () => {
    process.env.DATABASE_URL = UNREACHABLE_URL;
    process.env.DATABASE_CONNECT_TIMEOUT_MS = "300";
    const started = Date.now();
    expect(await pingDb()).toBe(false);
    expect(Date.now() - started).toBeLessThan(2000);
  }, 5000);

  it("an idle-client pool error is logged, not thrown", () => {
    process.env.DATABASE_URL = UNREACHABLE_URL;
    const pool = getDb().$client;
    expect(() => pool.emit("error", new Error("connection terminated"))).not.toThrow();
  });
});
