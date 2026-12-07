// Upgrade tests for migrations that validate or change existing rows: migrate a scratch database to an
// earlier version, load representative data, then apply the rest. Skipped without TEST_DATABASE_URL.

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { afterEach, describe, expect, it } from "vitest";
import { loadSeedData } from "../seed/data";
import { quantityRules } from "../seed/seed";
import * as schema from "./schema";
import { TEST_DATABASE_URL } from "./test-db";

const MIGRATIONS = path.resolve(import.meta.dirname, "../../drizzle");

/** A copy of the migrations folder that stops after the first `count` migrations. */
function migrationsUpTo(count: number): string {
  const dir = mkdtempSync(path.join(tmpdir(), "halal-migrations-"));
  cpSync(MIGRATIONS, dir, { recursive: true });
  const journalPath = path.join(dir, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8")) as { entries: unknown[] };
  journal.entries = journal.entries.slice(0, count);
  writeFileSync(journalPath, JSON.stringify(journal));
  return dir;
}

describe.skipIf(!TEST_DATABASE_URL)("migration upgrades (Postgres)", () => {
  const base = new URL(TEST_DATABASE_URL ?? "postgres://localhost/x");
  const scratchName = `${decodeURIComponent(base.pathname.slice(1))}_upgrade`;
  if (!/^[A-Za-z0-9_]+$/.test(scratchName)) throw new Error(`unexpected database name ${scratchName}`);
  const scratchUrl = new URL(base.toString());
  scratchUrl.pathname = `/${scratchName}`;
  const adminUrl = new URL(base.toString());
  adminUrl.pathname = "/postgres";

  async function admin(sqlText: string) {
    const client = new pg.Client({ connectionString: adminUrl.toString() });
    await client.connect();
    try {
      await client.query(sqlText);
    } finally {
      await client.end();
    }
  }

  const cleanup: (() => Promise<void> | void)[] = [];
  afterEach(async () => {
    for (const fn of cleanup.splice(0).reverse()) await fn();
  });

  /** Fresh scratch database migrated to the first `count` migrations. */
  async function databaseAt(count: number) {
    await admin(`drop database if exists "${scratchName}" with (force)`);
    await admin(`create database "${scratchName}"`);
    const pool = new pg.Pool({ connectionString: scratchUrl.toString(), max: 1 });
    const dir = migrationsUpTo(count);
    cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
    cleanup.push(() => admin(`drop database if exists "${scratchName}" with (force)`));
    cleanup.push(() => pool.end());
    const db = drizzle(pool, { schema });
    await migrate(db, { migrationsFolder: dir });
    return { pool, db };
  }

  it("0002 applies on top of 0001 loaded with the seed data", async () => {
    const { pool, db } = await databaseAt(2);
    // The seed always targets the latest schema (it writes tables from later migrations), so load only
    // the seed's catalog rows, which are what 0002 validates, with the 0001 columns.
    const { catalog } = loadSeedData();
    const cats = await db
      .insert(schema.categories)
      .values(catalog.categories.map((c) => ({ slug: c.slug, name: c.name, sort: c.sort })))
      .returning({ id: schema.categories.id, slug: schema.categories.slug });
    const catId = new Map(cats.map((c) => [c.slug, c.id]));
    await db.insert(schema.products).values(
      catalog.products.map((p) => ({
        plu: p.plu,
        categoryId: catId.get(p.category)!,
        name: p.name,
        unit: p.unit,
        priceCents: p.priceCents,
        specialPriceCents: p.specialPriceCents,
        ...quantityRules(p.unit),
      })),
    );

    await migrate(db, { migrationsFolder: MIGRATIONS });

    const { rows } = await pool.query<{ n: string }>("select count(*) as n from products");
    expect(Number(rows[0]?.n)).toBe(66);
    await expect(pool.query("update products set min_qty = 1.5 where unit = 'pc'")).rejects.toMatchObject({
      constraint: "products_whole_units",
    });
  });

  it("0002 refuses to apply over a fractional pc quantity and changes nothing (fix the row first)", async () => {
    const { pool, db } = await databaseAt(2);
    await pool.query(`insert into categories (id, slug, name) values ('00000000-0000-4000-8000-000000000001', 'test', 'Test')`);
    await pool.query(`
      insert into products (plu, category_id, name, unit, min_qty, step_qty)
      values (9001, '00000000-0000-4000-8000-000000000001', 'Fractional piece', 'pc', 0.5, 1)`);

    await expect(migrate(db, { migrationsFolder: MIGRATIONS })).rejects.toThrow();

    const { rows } = await pool.query<{ min_qty: string }>("select min_qty from products where plu = 9001");
    expect(rows[0]?.min_qty).toBe("0.50");
    const applied = await pool.query<{ n: string }>("select count(*) as n from drizzle.__drizzle_migrations");
    expect(Number(applied.rows[0]?.n)).toBe(2);
  });
});
