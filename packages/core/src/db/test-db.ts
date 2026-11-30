// Test helper for service tests against a real Postgres.
// Set TEST_DATABASE_URL (CI does; locally: docker compose up -d postgres). Tests that need it
// use `describe.skipIf(!TEST_DATABASE_URL)`. Never point it at a database you care about.

import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import type { Db } from "./client";
import * as schema from "./schema";

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL?.trim() || undefined;

const MIGRATIONS = path.resolve(import.meta.dirname, "../../drizzle");

class Rollback extends Error {}

/** Creates the test database if it is missing (via the server's `postgres` database). */
async function ensureDatabase(url: string): Promise<void> {
  const target = new URL(url);
  const name = decodeURIComponent(target.pathname.slice(1));
  if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error(`unexpected test database name "${name}"`);
  const admin = new URL(url);
  admin.pathname = "/postgres";
  const client = new pg.Client({ connectionString: admin.toString(), connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    const found = await client.query("select 1 from pg_database where datname = $1", [name]);
    if (found.rowCount === 0) await client.query(`create database "${name}"`);
  } catch (err) {
    // Another test file created it at the same moment: 42P04 duplicate_database, or 23505 when
    // both CREATE DATABASE statements pass the existence check together.
    const code = (err as { code?: string }).code;
    if (code !== "42P04" && code !== "23505") throw err;
  } finally {
    await client.end();
  }
}

// Test files run in parallel workers; serialize migrations so two workers never race
// to create the same tables in a fresh database.
const MIGRATION_LOCK_KEY = 7_779_001;

/** Opens a migrated test database. Call `close()` in afterAll. */
export async function openTestDb(): Promise<{ db: Db; close: () => Promise<void> }> {
  if (!TEST_DATABASE_URL) throw new Error("TEST_DATABASE_URL is not set");
  await ensureDatabase(TEST_DATABASE_URL);

  const lockClient = new pg.Client({ connectionString: TEST_DATABASE_URL, connectionTimeoutMillis: 5000 });
  await lockClient.connect();
  try {
    await lockClient.query("select pg_advisory_lock($1)", [MIGRATION_LOCK_KEY]);
    await migrate(drizzle(lockClient, { schema }), { migrationsFolder: MIGRATIONS });
  } finally {
    await lockClient.query("select pg_advisory_unlock($1)", [MIGRATION_LOCK_KEY]).catch(() => {});
    await lockClient.end();
  }

  const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 2, connectionTimeoutMillis: 5000 });
  const db = drizzle(pool, { schema });
  return { db, close: () => pool.end() };
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Runs `fn` in a transaction that is always rolled back, so tests leave no rows behind. */
export async function withRollback(db: Db, fn: (tx: Tx) => Promise<void>): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      await fn(tx);
      throw new Rollback();
    });
  } catch (err) {
    if (!(err instanceof Rollback)) throw err;
  }
}
