# Seed data

Imported from the WeDigitiz demo the owner has already seen (`halalicious-app-main`).
Used by the Step 2 seed script to load the catalog and locations into Postgres.

| File | Contents |
|---|---|
| `catalog.json` | 9 categories, 66 products (PLU, unit lb/pc/pack, price in cents or null = "Ask for price", special price, option groups), and the 4 option groups (Cut, Bone, Skin, Cleaning) |
| `locations.json` | Mesa storefront + 6 truck stops with pickup rules (weekly hours, slot length, lead time, days ahead, max per slot, closed dates) |
| `preorder.json` | Qurbani pre-order defaults (title, text, choices) |

**Before launch, confirm with the owner:** prices (23 items are "Ask for price"), specials,
truck stop addresses marked `"confirmed": false` (Queen Creek, Tempe, Tucson), and real pickup hours
(the demo used placeholders). Never put customer data in seed files.

## Loading it

```bash
docker compose up -d postgres
pnpm build && pnpm --filter @halalicious/api migrate   # tables first
pnpm --filter @halalicious/core seed                   # safe to run again
```

The seed upserts categories (by slug), option groups (by id), products (by PLU), locations (by id),
pickup rules and closed dates, then links every product to every location. Seeded fields are reset to
the values in these files on every run; location ↔ product links are only added, never removed.
With `SITE_ENV=production` it refuses unless you pass `--force`
(`pnpm --filter @halalicious/core seed -- --force`).

**In a deployed container** (Render shell), the api build ships the seed as `dist/seed.js` with these
JSON files in `dist/seed/`:

```bash
node /app/api/dist/seed.js            # all-in-one image (Render)
node dist/seed.js                     # api image
```

Same rules as above; `--force` is needed only where `SITE_ENV=production`.

Service tests run the seed against a throwaway database when `TEST_DATABASE_URL` is set, e.g.
`TEST_DATABASE_URL=postgres://halalicious:halalicious@localhost:5432/halalicious_test pnpm test`.

Brand files from the demo (logo mark, favicon) are in `apps/web/public/brand/`.
