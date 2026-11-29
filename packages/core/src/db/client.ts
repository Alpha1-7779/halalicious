import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;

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
    // Render's internal URL needs no TLS; set DATABASE_SSL=true for external URLs.
    ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
  });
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
  await pool?.end();
  pool = undefined;
  db = undefined;
}
