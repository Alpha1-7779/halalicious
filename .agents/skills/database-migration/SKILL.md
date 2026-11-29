---
name: database-migration
description: Use when adding or changing tables, columns, indexes or constraints in the Halalicious Postgres schema, or when generating, reviewing or applying a Drizzle migration. Not for read-only queries or for changing data in production.
---

# Database schema change and migration

Schema lives in `packages/core/src/db/schema.ts`. Migrations are generated SQL in
`packages/core/drizzle/` and applied by `apps/api` (`dist/migrate.js`) on deploy.

## Steps

1. Edit `schema.ts`. Follow the conventions below.
2. Generate: `pnpm db:generate`. Give the migration a clear name when prompted, or rename the SQL
   file before committing (keep the numeric prefix and update `meta/_journal.json` if you rename).
3. **Read the generated SQL line by line.** Check for:
   - accidental `DROP` of a column or table (renames often show up as drop + add),
   - `NOT NULL` added to a table that already has rows without a default or backfill,
   - missing indexes on foreign keys and on columns used in `WHERE` filters.
4. Apply locally: `docker compose up -d postgres`, `pnpm build`, `pnpm --filter @halalicious/api migrate`.
5. Run `pnpm test`. Add or update service tests that use the new columns.
6. Commit `schema.ts`, the SQL file and `meta/` together.

## Conventions

- Table names: plural snake_case (`orders`, `order_items`, `stock_levels`). Columns snake_case.
- Primary keys: `id` as `text` with a prefixed id (`ord_…`, `prd_…`) or `uuid`; be consistent within an area.
- Every table: `created_at` and `updated_at` as `timestamp with time zone`, default `now()`.
- Money: `integer` cents, column name ends in `_cents`.
- Quantities in pounds: `numeric(10,2)`; counts: `integer`.
- Status fields: Postgres enum or `text` with a check constraint; keep the allowed values in one
  place in core and in the contract.
- Foreign keys always declared; choose `on delete` deliberately (orders are never cascaded away).
- Personal data (name, phone, email) only in `customers`; other tables reference `customer_id`.

## Safe changes on a live database

| Change | Safe way |
|---|---|
| Add nullable column | One migration |
| Add NOT NULL column | Add nullable → backfill → set NOT NULL, across two releases |
| Rename column | Add new → write both → backfill → switch reads → drop old later |
| Drop column | Stop using it in code first, drop in a later release |
| Add index on a big table | `CREATE INDEX CONCURRENTLY` in a hand-written migration |

## Never

- Edit or delete a migration that is already merged to `main`.
- Run migrations against production from your machine. Production migrates only through deploy.
- Put real customer data in seed files.
