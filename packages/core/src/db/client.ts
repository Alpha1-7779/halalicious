import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase, type NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { envInt } from "../env";
import { logger } from "../logger";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema> & { $client: pg.Pool };
/** The shared database or an open transaction: what services accept, so tests can roll back. */
export type DbOrTx = PgDatabase<NodePgQueryResultHKT, typeof schema>;

let pool: pg.Pool | undefined;
let db: Db | undefined;

export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

/**
 * Connection settings shared by the app pool and the migration pool.
 * Blank or invalid values fall back to defaults (see envInt).
 */
function baseConfig(connectionString: string): pg.PoolConfig {
  return {
    connectionString,
    // Fail fast when the database is unreachable. Minimum 1 ms: pg treats 0 as "wait forever".
    connectionTimeoutMillis: envInt(process.env.DATABASE_CONNECT_TIMEOUT_MS, 5000, 1),
    // Render's internal URL needs no TLS; set DATABASE_SSL=true for external URLs.
    // Certificates are verified unless DATABASE_SSL_NO_VERIFY=true (last resort only).
    ssl:
      process.env.DATABASE_SSL === "true"
        ? { rejectUnauthorized: process.env.DATABASE_SSL_NO_VERIFY !== "true" }
        : undefined,
  };
}

function requireUrl(): string {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  return connectionString;
}

/** Settings for the shared app pool. Exported for tests. */
export function appPoolConfig(connectionString: string): pg.PoolConfig {
  return {
    ...baseConfig(connectionString),
    max: envInt(process.env.DATABASE_POOL_MAX, 5, 1),
    // Stops runaway queries in request handlers and jobs. 0 = no limit (set explicitly).
    statement_timeout: envInt(process.env.DATABASE_STATEMENT_TIMEOUT_MS, 10_000, 0),
  };
}

/** Settings for the one-off migration pool. Exported for tests. */
export function migrationPoolConfig(connectionString: string): pg.PoolConfig {
  return {
    ...baseConfig(connectionString),
    max: 1,
    // Migrations may build indexes or backfill data; by default they have no time limit.
    statement_timeout: envInt(process.env.MIGRATION_STATEMENT_TIMEOUT_MS, 0, 0),
  };
}

/** Lazily creates one shared pool. Throws if DATABASE_URL is missing. */
export function getDb(): Db {
  if (db) return db;
  pool = new pg.Pool(appPoolConfig(requireUrl()));
  // An idle client dropping (e.g. Postgres restart) emits "error" on the pool;
  // without a listener that would crash the process.
  pool.on("error", (err) => logger.error({ err }, "pg pool idle client error"));
  db = drizzle(pool, { schema });
  return db;
}

/** True when the database answers `select 1`. Never throws. */
export async function pingDb(): Promise<boolean> {
  if (!hasDatabase()) return false;
  try {
    await getDb().execute(sql`select 1`);
    return true;
  } catch {
    return false;
  }
}

/**
 * Applies pending migrations on a dedicated single-connection pool, so the app pool's
 * statement timeout never cuts a long migration short. The pool is closed afterwards.
 */
export async function runMigrations(migrationsFolder: string): Promise<void> {
  const migrationPool = new pg.Pool(migrationPoolConfig(requireUrl()));
  migrationPool.on("error", (err) => logger.error({ err }, "pg migration pool error"));
  try {
    await migrate(drizzle(migrationPool, { schema }), { migrationsFolder });
  } finally {
    await migrationPool.end();
  }
}

export async function closeDb(): Promise<void> {
  // Clear first so a second call (e.g. a signal during shutdown) does not end the pool twice.
  const current = pool;
  pool = undefined;
  db = undefined;
  await current?.end();
}
