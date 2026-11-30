# Feature spec: Step 2 — catalog, locations, pickup rules, specials display, branding

**Status:** Draft · **Owner decision needed:** Yes (see Open questions; defaults let work start) ·
**Design doc section:** "Decisions from the customer demo", "Stock and admin console"

## Problem
The live site (hal.tst.wedigitiz.com) is a holding page. Customers can't see what Halalicious sells,
where the truck and store are, or when they can pick up. The owner has the demo's catalog and
locations but no way to show them on the real app.

## Outcome
A customer on a phone opens the site, picks the Mesa storefront or a truck stop, and browses the
real catalog by category with prices, units, options and this week's specials, in Halalicious
branding. Ordering is not open yet (Step 3).

## User stories
- As a customer, I want to pick a location and see its address, hours and next pickup times so I know where and when to go.
- As a customer, I want to browse by category with price per lb, piece or pack so I know what things cost.
- As a customer, I want to see specials with the old price struck through so I spot deals.
- As a customer, I want items with no price to say "Ask for price" so I'm not confused.
- As the owner, I want the demo catalog and locations loaded so I can check them on my phone before launch.

## Rules
1. Money is integer cents; `price_cents` null means **Ask for price**.
2. A special is active when `special_price_cents` is set, is lower than `price_cents`, and now is within
   `[special_starts_at, special_ends_at)` (null bound = open). The API returns only the effective price
   and, when a special is active, the regular price for the strike-through. The browser never decides.
3. A product shows at a location only if it is `active` and has an active `location_products` row.
4. Hidden or deleted locations are not listed and their pages return 404.
5. Pickup slots come from the location's rules (Arizona time, UTC-7, no DST):
   - Weekly hours per day; slots start every `slot_minutes`; the last slot starts at close minus `slot_minutes`.
   - No slot earlier than now + `lead_minutes`; no day beyond today + `days_ahead`.
   - No slots on `location_closed_dates`.
   - `max_per_slot` is applied in Step 3, when orders exist. The generator already takes booked counts (zero for now).
6. Units: `lb` uses `min_qty` and `step_qty` (default 0.5 / 0.5); `pc` and `pack` use whole numbers.
7. Option groups (Cut, Bone, Skin, Cleaning) come from `option_groups`. A product offers only the groups linked in `product_option_groups`.
8. Apps never touch the database. Catalog and location logic lives in `packages/core/src/services/catalog.ts` and `locations.ts`.

## Scope
**In:** schema and migration; seed script from `packages/core/seed/`; contracts; core services
(catalog, locations, slot generator); public read API; brand foundation; home, locations and shop pages.

**Out:** cart and checkout (Step 3); stock grid and availability states beyond "available" (Step 4);
admin console (Step 4); per-location prices and specials scoped to locations (Step 4); product photos
upload (Step 4, seed may use none).

## Settings / owner decisions
| Setting | Values | Default until decided |
|---|---|---|
| none new | | |

Owner data (hours, addresses, ask-for-price items) is seed data, not settings. It is edited in admin in Step 4.

## Data changes
New tables in `packages/core/src/db/schema.ts`, one migration:

| Table | Columns |
|---|---|
| `categories` | id uuid pk, slug unique, name, sort int, active bool |
| `option_groups` | id text pk (`cut`, `bone`, `skin`, `clean`), label, choices jsonb (string[]), sort |
| `products` | id uuid pk, plu int unique, barcode text unique null, category_id fk, name, description null, unit enum (`lb`,`pc`,`pack`), price_cents int null, special_price_cents int null, special_starts_at tz null, special_ends_at tz null, min_qty numeric(6,2), step_qty numeric(6,2), image_url null, active bool, sort int, created_at, updated_at |
| `product_option_groups` | product_id fk, group_id fk, pk(product_id, group_id) |
| `locations` | id text pk (slug, e.g. `mesa`), kind enum (`storefront`,`truck`), name, address, city, state, zip, map_url null, whatsapp_url null, confirmed bool, hidden bool, deleted_at null, sort int |
| `location_pickup_rules` | location_id pk fk, weekly_hours jsonb (`{mon:{open,from,to},…}`), slot_minutes int, lead_minutes int, days_ahead int, max_per_slot int (0 = no limit) |
| `location_closed_dates` | location_id fk, date (date), reason null, pk(location_id, date) |
| `location_products` | location_id fk, product_id fk, active bool, pk(location_id, product_id) |

Checks: `price_cents >= 0`; `special_price_cents < price_cents`; `slot_minutes in (15,30,60)`.

**Seed:** `pnpm --filter @halalicious/core seed` upserts categories (by slug), option groups (by id),
products (by PLU), locations (by id), pickup rules, and links every product to every location. It is
idempotent and refuses to run when `SITE_ENV=production` unless `--force` is passed.

## API changes
All routes are behind `x-service-token` (only the web server calls the API).

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/v1/locations` | service | Visible locations with address, kind, map link, today's hours and next open day |
| GET | `/api/v1/locations/{id}` | service | One location with weekly hours and closed dates in the next `days_ahead` |
| GET | `/api/v1/locations/{id}/slots?date=YYYY-MM-DD` | service | Open pickup slots for a day: `{startsAt (UTC ISO), label ("10:30 AM")}` |
| GET | `/api/v1/catalog?locationId=` | service | Categories in sort order, each with products: id, plu, name, unit, priceCents or null, regularPriceCents when on special, minQty, stepQty, options, imageUrl |
| GET | `/api/v1/specials?locationId=` | service | Products with an active special at that location |

Errors: unknown or hidden location → 404 `LOCATION_NOT_FOUND`; bad date → 400 `VALIDATION`.

## UI changes
**Brand foundation (apps/web)**
- Tailwind v4 `@theme` tokens: `brand-green #14361F`, `brand-gold #D4A23A`, `oxblood #361E14`,
  `saffron #F7C21E`, `cream #FBF6EA`, `ink #1B1B1B`.
- Fonts with `next/font/google`: Archivo (700, 900) for headings and prices; Source Sans 3 for body.
- Header (green, logo from `public/brand/`), footer (oxblood: locations, WhatsApp, hours link).
- Truck-and-sunset scene as an SVG component (`<SunsetScene />`) for the home hero and empty states.
  Port it from the demo if usable; no stock photos.
- Contrast: gold and saffron text only on green or oxblood, never on cream. Tap targets at least 44 px.

**Pages**
| Route | Content |
|---|---|
| `/` | Hero with scene and "Zabiha halal meat, Mesa and on the truck"; location chips with next pickup; "This week's specials" row; category tiles |
| `/locations` | Cards: name, kind badge, address, map link, weekly hours, closed dates, "Shop this location" |
| `/shop?location=mesa` | Location switcher; sticky category tabs; product cards with name, price and unit ("$9.99 / lb"), "Ask for price", special strike-through, options summary ("Cut, Bone"); Add button disabled with "Ordering opens soon" |

The chosen location is kept in a `hal_location` cookie. States for every page: loading skeleton, empty
(scene + "No items at this stop yet"), error with retry, 404 for hidden locations.

## Messages
None in Step 2.

## Acceptance criteria
- [ ] Given a fresh database, when the seed runs twice, then there are 9 categories, 66 products, 7 locations, and no duplicates.
- [ ] Given `SITE_ENV=production`, when the seed runs without `--force`, then it exits with an error and writes nothing.
- [ ] Given a product with null price, when the catalog loads, then it shows "Ask for price" and `priceCents` is null.
- [ ] Given a special with an end date in the past, when the catalog loads, then the regular price shows and no strike-through.
- [ ] Given Mesa rules 10:00–19:00 with 30-minute slots and 120-minute lead, when it is 14:10 Arizona time, then today's first slot is 16:30 and the last is 18:30.
- [ ] Given a closed date, when slots are requested for that day, then the list is empty.
- [ ] Given a hidden location, when `/shop?location=<id>` opens, then it shows 404.
- [ ] Given a 390 px wide phone, when the shop page loads, then category tabs stick and nothing overflows sideways.
- [ ] Contrast checks pass WCAG AA for body text and buttons.
- [ ] `pnpm check:agents && pnpm typecheck && pnpm test && pnpm build` pass.

## Open questions
- Prices for the 23 "Ask for price" items, or confirm they stay that way.
- Real pickup hours for the Mesa storefront and each truck stop (seed uses demo placeholders).
- Confirm the Queen Creek, Tempe and Tucson addresses and whether those stops are active.
- Which products are not sold on the truck (seed links every product to every location).
