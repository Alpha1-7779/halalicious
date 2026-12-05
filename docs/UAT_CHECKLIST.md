# Halalicious — acceptance checks and sign-off

One row per task in `docs/PROJECT_PLAN.md`. Each row says what **you** (Gowtham, or the owner where marked)
do to check the work without reading code, and when it passes. Fill in **Sign-off** (date and initials, or
❌ with a note) and **Notes** in the PR that finishes the task, or hand the notes to the agent as feedback.

Where to check:

| Place | How |
|---|---|
| **Test site** | https://hal.tst.wedigitiz.com on your phone (390 px) and a laptop |
| **Local** | `docker compose up -d postgres && pnpm install && pnpm build && pnpm --filter @halalicious/api migrate && pnpm --filter @halalicious/core seed && pnpm dev`, then http://localhost:3000 |
| **GitHub** | Actions tab for CI; Pull requests for review |
| **Render** | Dashboard → service → Environment, Logs, Shell |
| **API** | `curl -H "x-service-token: $API_SERVICE_TOKEN" http://localhost:4000/api/v1/...` (local only; the API is private on Render) |

Status marks: ✅ signed off · ❌ failed, see Notes · ⬜ not checked yet · n/a not checkable by hand.

---

## Step 0 · Foundation

| # | How to check | Pass when | Sign-off | Notes |
|---|---|---|---|---|
| F1 | Open the repo root. Folders `apps/web`, `apps/api`, `apps/worker`, `packages/core`, `packages/contracts` exist. Run `pnpm install && pnpm typecheck`. | Typecheck finishes with no errors. | ⬜ | |
| F2 | Local: `docker compose --profile all up --build`. Open http://localhost:3000 and http://localhost:3000/health. Then `docker compose --profile split up --build` and repeat. | Both profiles serve the storefront; `/health` returns `{"status":"ok","service":"web"}`. `docker compose logs app` shows `[start-all] started api`, `worker`, `web`. | ⬜ | |
| F3 | GitHub → Actions. Open the run for the latest merge to `main`. | Jobs "Typecheck, test, build" and "Build image and deploy to Render" are green; the deploy step prints `Render deploy triggered for ghcr.io/.../halalicious-all:sha-…`. | ⬜ | |
| F4 | Render → service → Events. Open the test site. | Latest deploy says "Live"; site loads over HTTPS with the Halalicious header. | ⬜ | |
| F5 | On the test site open `/robots.txt`. In browser dev tools → Network → first request → Response headers. | `robots.txt` says `Disallow: /`; header `X-Robots-Tag: noindex, nofollow` is present. (On the real domain with `SITE_ENV=production` both must be absent.) | ⬜ | |
| F6 | Run `pnpm check:agents`. Open `AGENTS.md` and `.agents/skills/`. | Command prints nothing and exits 0; every skill in the folder is in the AGENTS.md table. | ⬜ | |
| F7 | Open `docs/adr/0001-mvp-stack-and-hosting.md`. | Status Accepted; decisions match what is deployed (one `all` image on Render, Postgres, outbox plan). | ⬜ | |
| F8 | Run `git worktree list` while an agent works. | Each agent has its own folder and branch; the main checkout stays on `main`. | ⬜ | |
| F9 | In Claude Code type `/impeccable audit` on a storefront page branch. | It runs and reports findings; no hook fires on normal edits; `.impeccable/config.json` has telemetry off. | ⬜ | |

## Step 1 · Skeleton

| # | How to check | Pass when | Sign-off | Notes |
|---|---|---|---|---|
| S1 | Local psql: `docker compose exec postgres psql -U halalicious -c '\d settings'`. | Table exists with `key`, `value jsonb`, `updated_at`. | ⬜ | |
| S2 | Local: `curl localhost:4000/health`, `curl localhost:4000/ready`, `curl localhost:4000/api/v1/meta`, then the same `meta` call with the `x-service-token` header. | `health` ok; `ready` `{"status":"ok","db":true}`; `meta` without token → 401 `UNAUTHORIZED`; with token → name, version, time, `timezone: America/Phoenix`. | ⬜ | |
| S3 | Local `pnpm dev`; watch the worker output for two minutes. Then stop Postgres (`docker compose stop postgres`) and watch again. | A `scheduled jobs pass complete` line every 60 s; with Postgres down a `database not reachable; skipping this pass` warning and no crash. | ⬜ | |
| S4 | Local: stop Postgres, then `curl localhost:4000/ready` and read the api log line. | Log has `"message":"details withheld"` and no connection string, host or password anywhere in the line. | ⬜ | |

## Step 2 · Storefront

| # | How to check | Pass when | Sign-off | Notes |
|---|---|---|---|---|
| T1 | Local: run `pnpm --filter @halalicious/core seed` twice. Then `SITE_ENV=production pnpm --filter @halalicious/core seed`. | Both runs print the same counts (9 categories, 66 products, 7 locations) and no duplicate errors. The production run refuses with "Refusing to seed: SITE_ENV=production" and changes nothing. | ⬜ | |
| T2 | Local API: `/api/v1/locations/mesa/slots?date=<today>` at about 14:10 Arizona time (or ask the agent to show the test for the 14:10 case). Also request a Sunday for a truck stop closed on Sundays, and a date 30 days out. | Mesa 10:00–19:00, 30-min slots, 120-min lead: first slot label `4:30 PM`, last `6:30 PM`. Closed weekday and out-of-window dates return `slots: []`. | ⬜ | |
| T3 | Local or test site: open `/styleguide`. On the real domain later it must 404. | Shows palette, Archivo headings, Source Sans body, Button, Badge, PriceTag in three states (regular, special struck through, "Ask for price"), skeleton, empty state with the truck scene. "Try again" on an error does not crash. | ⬜ | |
| T4 | Local API: `/api/v1/catalog?locationId=mesa`, `/api/v1/specials?locationId=mesa`, `/api/v1/locations/does-not-exist`, `/api/v1/locations/mesa/slots?date=bad`. | Catalog grouped by category with `priceCents`, `regularPriceCents` only when on special, `null` price for Ask-for-price items; specials lists only products with `regularPriceCents`; unknown location → 404 `LOCATION_NOT_FOUND`; bad date → 400 `VALIDATION` with a `details` list. | ⬜ | |
| T5 | Test site on your phone: `/`, `/locations`, `/shop?location=mesa`, `/shop?location=nope`. Turn on airplane mode and reload once. | Home shows hero, location chips with next pickup, specials row, category tiles. Locations shows cards with hours and closures. Shop shows sticky category tabs, prices like `$9.99 / lb`, "Ask for price", Special badge, Add disabled with "Ordering opens soon". Unknown location → "Location unavailable" page. Nothing scrolls sideways at 390 px. Offline reload shows the "We couldn't load this page" screen with Try again and Call. Revisit `/shop` without a query: it remembers the last location. | ⬜ | |
| T6a | Render → Shell: `ls /app/api/dist/seed.js`. | File exists. | ⬜ | |
| T6b | Render → Environment: `SITE_ENV` present (`test`). Render → Shell: `node /app/api/dist/seed.js`. Reload the test site. | Seed prints `seed complete` with counts; test site shows the 7 locations and the catalog. | ⬜ | |
| T6c | **Owner**: send the test-site link and the five open questions from `docs/specs/step-2-catalog-locations.md`. | Owner replies with prices or "keep Ask for price", real hours per stop, address confirmations, truck-only exclusions. Answers recorded in the spec's Open questions and in `docs/PROJECT_PLAN.md`. | ⬜ | |
| T6d | Read the `/impeccable audit` report attached to the PR. | No contrast failures; all tap targets ≥ 44 px; headings in order; agent fixed or justified every finding. | ⬜ | |

## Step 2.1 · Review follow-ups

| # | How to check | Pass when | Sign-off | Notes |
|---|---|---|---|---|
| R1 | Test site after deploy: footer and header load, `/styleguide` error retry works (ask the agent to trigger the error page). Render logs: find any `err` entry. | Every logged error has `"message":"details withheld"`. `render.yaml` lists `SITE_ENV`. | ⬜ | |
| R2 | Change the phone number in the setting or env var, redeploy or restart, open the home page and the error page. **Owner** confirms the number. | Call button and WhatsApp link use the new number everywhere; no number remains hard-coded in `apps/web/src`. | ⬜ | |
| R3 | Open `.env.example`; compare with the variables `docker-compose.yml`, `render.yaml` and `start-all.mjs` use. Check `package.json` engines, `.nvmrc`, Dockerfile. | Every variable the code reads is listed with a comment. Node 24 everywhere. | ⬜ | |
| R4 | Run `pnpm --filter @halalicious/web test`. | Real Vitest run with tests for `storefront.ts` and `api.ts`, all passing, instead of the "no tests yet" echo. | ⬜ | |
| R5 | Local: open the home page with dev tools → Network on the api, or read the api log. | One `/locations` call and no `/slots` calls on `/` and `/locations`; next-pickup text unchanged. | ⬜ | |
| R6 | Local: start web with `NODE_ENV=production` and no `API_SERVICE_TOKEN`. | Web exits at startup with a clear message instead of serving 500s. `preorder.json` removed or used. | ⬜ | |

## Step 2b · Demo look and owner-published pickups

| # | How to check | Pass when | Sign-off | Notes |
|---|---|---|---|---|
| B1 | Open `docs/adr/README.md` and `docs/specs/step-2b-*.md` on `main`. | ADR-0002 row present with status Accepted; task split exists. | ⬜ | |
| B2 | Local: migrate and seed. psql `\d pickup_windows`; `select * from pickup_windows order by date limit 10;`. | Table exists; sample windows are dated from today forward and flagged as samples; `settings` has `seasonal_sale`. | ⬜ | |
| B3 | Local API: slots for a date with a window, a date without, and `/locations`. | Date with window returns slots inside it only; date without → `slots: []`; `/locations` shows `nextPickup` like "Sat, Dec 6 · 10:00 AM–4:00 PM" or null. | ⬜ | |
| B4 | Test site: toggle your phone between light and dark mode. Compare to https://halalicious-app.onrender.com. | Colours match the demo tokens in both modes; text readable everywhere; audit report shows AA passes. | ⬜ | |
| B5 | Test site `/` on the phone. Switch `seasonal_sale` off (setting) and reload. | Hero, "Order in three steps", halal badge, location tiles present. With sale on: top bar and home panel show; with sale off: neither renders. | ⬜ | |
| B6 | Tap a location tile. Try a date with no window. | Lands on that location's store page; days without windows read "Not available"; a location with nothing published says "Pickup times coming soon" and has no slots. | ⬜ | |
| B7 | Tap "Reserve now", fill item, quantity, location, day, tap "Send on WhatsApp". | WhatsApp opens a chat to the business number with all fields in the message; the number comes from env, not code. | ⬜ | |
| B8 | **Owner** walks the test site next to the demo. | Owner says the look and flow match; differences listed in Notes. | ⬜ | |

## Step 3 · Ordering

| # | How to check | Pass when | Sign-off | Notes |
|---|---|---|---|---|
| T7 | Read `docs/specs/step-3-ordering.md` and the new ADR. | Spec has rules, data, API, UI, messages, acceptance criteria; ADR names the auth library and why email codes. | ⬜ | |
| T8 | Local: migrate; psql `\dt`. Read the migration SQL in the PR. | New tables present; `orders.status` has the allowed values only; money columns are integers; migration is additive. | ⬜ | |
| T9 | Open `packages/contracts/src/orders.ts` (or the PR diff). | Checkout request has no price fields; order response has cents and UTC times; every route in the spec has a schema. | ⬜ | |
| T10 | Ask the agent for the test list, or run `pnpm --filter @halalicious/core test -- pricing`. | Cases: 0.5-lb steps, pc whole numbers, estimate = qty × price in cents with no floats, sell-through buffer applied. | ⬜ | |
| T11 | Ask the agent to render each email to an HTML file (`pnpm --filter @halalicious/core render-messages` or the test snapshot). Open them on your phone. | Six emails and the Telegram text read well; no WhatsApp promise; phone and address correct; money shows `$12.50`. | ⬜ | |
| T12 | Local API or UI once T18 exists: place an order; try to confirm it twice; decline a confirmed order. | Order saved Pending with outbox rows in the same transaction (agent shows the test); second confirm is a no-op with a clear message; decline after confirm is refused. Totals come from the database even if the request sends other prices. | ⬜ | |
| T13 | Local: set stock Goat 5 lb; order 3 lb from phone A and 3 lb from phone B. Decline order A. Flip `stock_mode` between `weekly_pool` and `per_stop` and repeat. | Second order is refused or shows Sold out; after decline the stock is back; both modes behave as the spec says. | ⬜ | |
| T14 | Local: place an order with Resend in test mode and your own Telegram test group. Then set a wrong Resend key and place another. | Customer email, owner email and Telegram alert arrive within a minute. With the bad key the outbox row retries (1, 5, 15, 60 min) and a Telegram `outbox.failed` message arrives after the last retry. | ⬜ | |
| T15 | Test site: sign in with your email; enter a wrong code three times; then the right code. Place a guest order with the same email first and check history after sign-in. | Code arrives; wrong codes are limited; right code signs you in for 60 days; guest order appears in history; a different email cannot see it. Owner magic link works only for allowlisted addresses. | ⬜ | |
| T16 | Open a Confirm link from the owner email in a second browser without a session; open it twice; open a 2-day-old link. Submit 6 orders from one phone number in a day. | Link shows the order and a button; the change happens only after tapping; second use says "already confirmed"; expired link refused; sixth order blocked; Turnstile widget present on checkout. | ⬜ | |
| T17 | Test site on phone: product page, add 1.5 lb goat with Cut = Curry; open cart; change quantity. | Stepper moves in 0.5-lb steps for lb and whole numbers for pc/pack; estimate updates; cart survives a reload. | ⬜ | |
| T18 | Checkout on phone: pick location and slot, enter details, submit. Open the status link. | Only published or open slots are offered; order number and "received" status show; the link works from another device; the page without the token shows nothing. | ⬜ | |
| T19 | Account pages on phone with `customer_cancel=call_only`, then `pending_only`. | Profile saves; history lists orders; with `call_only` the detail shows the call/text buttons; with `pending_only` a Cancel button appears only while Pending and stock is released after cancel. | ⬜ | |
| T20 | Open the confirm page from Telegram on your phone; change the time; mark one item unavailable; confirm. | Customer gets the confirmed email with the new time, address, map link and `.ics`; a changed-items email if an item was removed. | ⬜ | |
| T21 | GitHub → Actions → latest run → Playwright report. | Browse → order → confirm → emails pass in CI; screenshots attached. | ⬜ | |
| T22 | Read the audit report in the PR. | Same bar as T6d on every new page. | ⬜ | |
| T23 | **Owner** places a real test order on the test site and confirms it from his phone. | Owner can do it without help; feedback recorded; Resend domain verified; Telegram group has the owner. | ⬜ | |

## Step 4 · Admin console

| # | How to check | Pass when | Sign-off | Notes |
|---|---|---|---|---|
| T24 | Open `/admin` signed in as owner on phone and laptop. | Sidebar with badge counts, breadcrumb, search, KPI cards, tables sort and filter, toasts on save; brand colours. | ⬜ | |
| T25 | Read migration SQL in the PR; psql `\dt`. | Tables present; `orders.source` enum; `external_ref` unique per integration; additive only. | ⬜ | |
| T26 | Create a manager and a staff user scoped to Mesa. Sign in as each. | Manager sees orders, stock, inventory, specials, banners, cost; no staff or settings. Staff sees only Mesa orders and stock counts, no prices or cost. Disabling a login signs them out at once. | ⬜ | |
| T27 | Filter orders by location, status, date. Open one; Confirm, Change, Ready, Picked up. Use New order for a phone order and a walk-in. | Each action moves status correctly and sends the right message; phone order saved Confirmed; walk-in saved Picked up with payment method and stock deducted. | ⬜ | |
| T28 | Edit a location, add a closed date, use Copy items from Mesa to a truck. | Changes appear on the storefront immediately; copied products show at the truck. | ⬜ | |
| T29 | New week → Copy last week; edit Goat to 80 lb; Publish. On Stock today tap +/− and Sold out. | Shop shows items for that week; Sold out hides the item regardless of count; transfer between stops updates both. | ⬜ | |
| T30 | Set a special and a per-location price override for a truck. Place an order at the truck and at Mesa. | Truck order uses the override; Mesa uses the global price; strike-through correct. | ⬜ | |
| T31 | Upload a CSV with 2 price changes, 1 new item, 1 removal. Export CSV. Scan a barcode. | Preview says "2 prices changed, 1 new item, 1 removed" before applying; export opens in Excel; scanner finds the product by PLU or barcode. | ⬜ | |
| T32 | Open Customers; open one; block them; have them try to order. | List shows contact, order count, total, last order; blocked customer cannot check out. | ⬜ | |
| T33 | Create a banner with image, start tomorrow, end next week, link to a special; toggle Live. | Not shown today; shown tomorrow; image ≤ 2 MB resized; link goes to the special; reorder works. | ⬜ | |
| T34 | Change `customer_cancel`, `stock_mode`, cut-off, reminder delay, notification email, Zelle name. | Each change takes effect without redeploy; wrong values rejected with a message. | ⬜ | |
| T35 | Open Overview for 7, 30, 90 days; export. | Numbers match a hand count of test orders; chart renders; CSV opens. | ⬜ | |
| T36 | Create an API key with `orders` scope; call the integrations route twice with the same `Idempotency-Key`; call a `stock` route with that key. | One order created, not two; stock route refused for missing scope; revoked key stops working at once. | ⬜ | |

## Step 5 · Launch hardening

| # | How to check | Pass when | Sign-off | Notes |
|---|---|---|---|---|
| L1 | GitHub → Actions → backup workflow; Cloudflare R2 bucket. Run the restore runbook on a scratch database. | Nightly dump present, 30-day retention; restored database serves the storefront. | ⬜ | |
| L2 | Trigger a test error (agent provides a route). Open Sentry. | Event appears with service name and release; no customer data in it. | ⬜ | |
| L3 | Open a PR with a fake secret in a comment. | Gitleaks job fails the PR; Docker build job runs on PRs. | ⬜ | |
| L4 | Open the real domain. Check the padlock and Cloudflare proxy status. | HTTPS valid; Cloudflare proxied; Turnstile shows on checkout. | ⬜ | |
| L5 | Google Rich Results Test on `/locations`. | `LocalBusiness` detected per location, no errors. | ⬜ | |
| L6 | Read the checkout page footer; check the Render workspace plan. | Privacy note present; Render confirms client production use on the current plan. | ⬜ | |
| L7 | **Owner** confirms an order, marks Ready and Picked up, publishes next week's pickups, without help. Runbook read. | Owner completes all four; `incident-triage` contacts filled in. | ⬜ | |
| L8 | Real domain: `/robots.txt`, response headers, Google Search Console. | `Allow: /`, no `X-Robots-Tag`, site indexed within a week. | ⬜ | |

---

## Feedback template

Paste into the PR or hand to the agent:

```
Task: T18
Result: ❌
Device: iPhone 14, Safari, test site
Steps: picked Gilbert Sat, 10:30 slot, submitted
Saw: spinner for 10 s then "We couldn't load this page"
Expected: order number and received status
```
