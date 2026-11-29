import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { logger } from "../logger";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema> & { $client: pg.Pool };

let pool: pg.Pool | undefined;
let db: Db | undefined;

export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

/** Lazily creates one shared pool. Throws if DATABASE_URL is missing. */
export function getDb(): Db {
  if (db) return db;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  pool = new pg.Pool({
    connectionString,
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    // Fail fast when the database is unreachable instead of waiting forever.
    connectionTimeoutMillis: Number(process.env.DATABASE_CONNECT_TIMEOUT_MS ?? 5000),
    statement_timeout: 10_000,
    // Render's internal URL needs no TLS; set DATABASE_SSL=true for external URLs.
    // Certificates are verified unless DATABASE_SSL_NO_VERIFY=true (last resort only).
    ssl:
      process.env.DATABASE_SSL === "true"
        ? { rejectUnauthorized: process.env.DATABASE_SSL_NO_VERIFY !== "true" }
        : undefined,
  });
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

export async function runMigrations(migrationsFolder: string): Promise<void> {
  await migrate(getDb(), { migrationsFolder });
}

export async function closeDb(): Promise<void> {
  // Clear first so a second call (e.g. a signal during shutdown) does not end the pool twice.
  const current = pool;
  pool = undefined;
  db = undefined;
  await current?.end();
}
