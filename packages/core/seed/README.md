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

Brand files from the demo (logo mark, favicon) are in `apps/web/public/brand/`.
