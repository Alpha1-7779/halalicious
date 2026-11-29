import { afterEach, describe, expect, it } from "vitest";
import { appPoolConfig, closeDb, getDb, migrationPoolConfig, pingDb } from "./client";

const ENV_KEYS = [
  "DATABASE_URL",
  "DATABASE_CONNECT_TIMEOUT_MS",
  "DATABASE_POOL_MAX",
  "DATABASE_STATEMENT_TIMEOUT_MS",
  "MIGRATION_STATEMENT_TIMEOUT_MS",
] as const;
const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

function restore(key: string, value: string | undefined) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

afterEach(async () => {
  await closeDb();
  for (const key of ENV_KEYS) restore(key, saved[key]);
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

  it("blank env values fall back to defaults instead of 0", () => {
    process.env.DATABASE_POOL_MAX = "";
    process.env.DATABASE_CONNECT_TIMEOUT_MS = "";
    process.env.DATABASE_STATEMENT_TIMEOUT_MS = "";
    const config = appPoolConfig(UNREACHABLE_URL);
    expect(config.max).toBe(5);
    expect(config.connectionTimeoutMillis).toBe(5000);
    expect(config.statement_timeout).toBe(10_000);
  });

  it("a 0 pool size or connect timeout is raised to the minimum", () => {
    process.env.DATABASE_POOL_MAX = "0";
    process.env.DATABASE_CONNECT_TIMEOUT_MS = "0";
    const config = appPoolConfig(UNREACHABLE_URL);
    expect(config.max).toBe(1);
    expect(config.connectionTimeoutMillis).toBe(1);
  });

  it("migrations use one connection with no statement timeout by default", () => {
    process.env.DATABASE_STATEMENT_TIMEOUT_MS = "10000";
    delete process.env.MIGRATION_STATEMENT_TIMEOUT_MS;
    const config = migrationPoolConfig(UNREACHABLE_URL);
    expect(config.max).toBe(1);
    expect(config.statement_timeout).toBe(0);
  });

  it("migration timeout can be set explicitly", () => {
    process.env.MIGRATION_STATEMENT_TIMEOUT_MS = "600000";
    expect(migrationPoolConfig(UNREACHABLE_URL).statement_timeout).toBe(600_000);
  });
});
