# Halalicious — project plan and task tracker

Source of truth for scope: the "Halalicious MVP — Architecture & Design" doc (link in `docs/adr/README.md`).
This file tracks **who does what, with which tool, and where it stands**. Update the Status column in the
PR that finishes a task. Step 2 detail lives in `docs/specs/step-2-tasks.md`; later steps get their own
spec and task split when they start.

Last updated: 2026-12-05. Per-task acceptance checks and sign-off: `docs/UAT_CHECKLIST.md`.

## How to read this

| Column | Meaning |
|---|---|
| Tool | **Claude Code** (multi-package work, domain rules, schema, API), **Codex** (single-package work with a fixed contract: pure functions, UI, pages), **Gowtham** (human: merges, Render, owner contact), **CI** (GitHub Actions), **Owner** (business decision) |
| Skills | Repo skills from `.agents/skills/` the task must load |
| Status | ✅ Done (PR #) · 🔄 In progress · ⬜ Not started · ⏸ Blocked (on what) |

Rules for every task: `AGENTS.md`, one worktree per agent (`docs/agents-worktrees.md`), PR template
`.agents/templates/pr-description.md`, review by the other agent with `code-review` before Gowtham merges.

## Progress at a glance

| Step | Goal | Status |
|---|---|---|
| 0 · Foundation | Monorepo, Docker, CI/CD, Render, agent harness | ✅ Done |
| 1 · Skeleton | Settings table, health checks, worker loop | ✅ Done |
| 2 · Storefront | Catalog, locations, pickup rules, specials, branding | 🔄 Code done; owner review open |
| 2.1 · Review follow-ups | Fixes from the 2026-12-05 repo review | 🔄 1 of 6 done |
| 2b · Demo look and published pickups | Demo tokens and dark mode, location tiles, owner-published pickup windows, seasonal sale | ⏸ Spec on `feature/step2b-spec`, merge pending |
| 3 · Ordering | Cart, checkout, orders, stock reservation, outbox, emails, Telegram, customer sign-in | ⬜ Not started |
| 4 · Admin console | Orders, stock, inventory, locations, customers, staff, banners, settings, reports | ⬜ Not started |
| 5 · Launch hardening | Backups, Sentry, Gitleaks, Cloudflare, domain, SEO, owner training | ⬜ Not started |
| Later | Online payments, integrations API live, webhooks, Telegram shortcuts | ⬜ Deferred |

## Step 0 · Foundation — ✅ Done

| # | Task | Tool | Skills | Status |
|---|---|---|---|---|
| F1 | pnpm monorepo: `apps/web`, `apps/api`, `apps/worker`, `packages/core`, `packages/contracts` | Claude Code | — | ✅ Done |
| F2 | One Dockerfile with `web`, `api`, `worker`, `all` targets; `start-all.mjs` supervisor; compose profiles | Claude Code | `release-deploy` | ✅ Done |
| F3 | GitHub Actions: typecheck, test, build, GHCR push, Render deploy hook | Claude Code | `release-deploy` | ✅ Done |
| F4 | Render blueprint and `docs/RENDER_SETUP.md`; test site hal.tst.wedigitiz.com | Gowtham | — | ✅ Done |
| F5 | `SITE_ENV` controls indexing (robots + `X-Robots-Tag`) | Claude Code | `ui-page` | ✅ Done (#3) |
| F6 | Agent harness: `AGENTS.md`, skills, templates, `check:agents` in CI | Claude Code | — | ✅ Done |
| F7 | ADR-0001 stack and hosting | Gowtham | `architecture` | ✅ Done |
| F8 | One agent per worktree rule and doc | Claude Code | — | ✅ Done (#10) |
| F9 | `impeccable` frontend review skill, hooks off | Gowtham + Claude Code | `skill-audit` | ✅ Done (#14) |

## Step 1 · Skeleton — ✅ Done

| # | Task | Tool | Skills | Status |
|---|---|---|---|---|
| S1 | `settings` table and migration 0000 | Claude Code | `database-migration` | ✅ Done |
| S2 | API `/health`, `/ready`, `/api/v1/meta` behind service token | Claude Code | `api-endpoint` | ✅ Done |
| S3 | Worker loop and once mode, `runScheduledJobs` placeholder | Claude Code | `notifications-outbox` | ✅ Done |
| S4 | Pino logger with `safeError` (no secrets or customer data in logs) | Claude Code | — | ✅ Done (#12, #15) |

## Step 2 · Storefront — 🔄 Owner review open

Spec: `docs/specs/step-2-catalog-locations.md`. Tasks: `docs/specs/step-2-tasks.md`.

| # | Task | Tool | Skills | Status |
|---|---|---|---|---|
| T1 | Schema, migration 0001/0002, idempotent seed with production guard | Claude Code | `database-migration`, `testing` | ✅ Done (#5) |
| T2 | Pure pickup slot generator (Arizona time) | Codex | `order-domain-rules`, `testing` | ✅ Done (#6) |
| T3 | Brand foundation: tokens, fonts, Header, Footer, Button, Badge, PriceTag, SunsetScene, `/styleguide` | Codex | `ui-page` | ✅ Done (#8) |
| T4 | Contracts, catalog and locations services, public read API | Claude Code | `api-endpoint`, `order-domain-rules`, `testing` | ✅ Done (#9) |
| T5 | Customer pages `/`, `/locations`, `/shop`; cookie; loading, empty, error, 404 states | Codex | `ui-page` | ✅ Done (#13) |
| T6a | Seed command shipped in the api image | Claude Code | `release-deploy` | ✅ Done (#11) |
| T6b | Deploy to test, run seed on the test database | Gowtham | `release-deploy` | 🔄 Confirm `SITE_ENV` is set on Render (see #15) and seed has run |
| T6c | Owner review on his phone; collect answers to the open questions below | Gowtham + Owner | — | ⬜ Not started |
| T6d | Run `/impeccable audit` on the storefront pages, fix findings | Codex | `ui-page`, `impeccable` | ⬜ Not started |

## Step 2.1 · Review follow-ups (2026-12-05) — 🔄

| # | Task | Tool | Skills | Status |
|---|---|---|---|---|
| R1 | Scrub every `err` log via pino serializer; `SITE_ENV` required on Render; styleguide `reset` prop | Claude Code | `code-review` | ✅ Done (#15) |
| R2 | Move the order phone number out of `apps/web/src/lib/storefront-contact.ts` into a setting or env var; verify the number with the owner | Claude Code + Owner | `feature-development` | ⬜ Not started |
| R3 | Add missing variables to `.env.example` (`WORKER_MODE`, `WORKER_INTERVAL_SECONDS`, `RUN_MIGRATIONS`, `API_PORT`, `APP_VERSION`, `SERVICE_NAME`, `PORT`, `HOST`) and align Node 24 across `engines`, tsup target | Codex | — | ⬜ Not started |
| R4 | Vitest for `apps/web/src/lib/storefront.ts` and `api.ts`; replace the "no tests yet" script | Codex | `testing` | ⬜ Not started |
| R5 | Drop the N+1 slot fetch: add the first open slot to `LocationSummary.nextOpenDay`; web stops calling `/slots` per location | Claude Code | `api-endpoint`, `ui-page` | ⬜ Not started |
| R6 | Web fails fast when `API_SERVICE_TOKEN` is unset in production; decide whether `/ready` stays public; delete unused `seed/preorder.json` or wire it up | Codex | — | ⬜ Not started |

## Step 2b · Demo look and owner-published pickups — ⏸ Spec merge pending

Spec and ADR-0002 live on branch `feature/step2b-spec` (docs only, merges clean). Tasks start after it merges.
Supersedes weekly hours as the source of pickup availability.

| # | Task | Tool | Skills | Status |
|---|---|---|---|---|
| B1 | Merge the Step 2b spec and ADR-0002; add the ADR row to `docs/adr/README.md`; task split | Gowtham + Claude Code | `feature-development` | ⬜ |
| B2 | Schema: `pickup_windows` (location, Arizona date, start, end); `settings.seasonal_sale`; seed sample windows relative to run date, marked as samples | Claude Code | `database-migration` | ⬜ |
| B3 | `generateSlots` takes a window instead of weekly hours; locations service reports next published pickup; contracts updated | Claude Code | `order-domain-rules`, `api-endpoint`, `testing` | ⬜ |
| B4 | Demo colour tokens with light and dark via `prefers-color-scheme`; contrast pass | Codex | `ui-page`, `impeccable` | ⬜ |
| B5 | Home: hero, "Order in three steps", halal badge, seasonal-sale top bar and panel, location tiles | Codex | `ui-page` | ⬜ |
| B6 | Location store page replaces `/shop?location=` chips; "Not available" days; "Pickup times coming soon" | Codex | `ui-page` | ⬜ |
| B7 | Reserve panel: item, quantity, location, preferred day; "Send on WhatsApp" with the business number from env | Codex | `ui-page` | ⬜ |
| B8 | Deploy to test; owner compares against the approved demo | Gowtham + Owner | `release-deploy` | ⬜ |

## Step 3 · Ordering — ⬜ Not started

Needs a spec (`docs/specs/step-3-ordering.md`) and task split first. Proposed split below; waves run
in parallel where folders do not overlap.

**Wave 1 (parallel)**

| # | Task | Tool | Skills | Status |
|---|---|---|---|---|
| T7 | Spec and task split for Step 3; ADR for auth library choice (Better Auth email code) | Claude Code + Gowtham | `feature-development`, `architecture` | ⬜ |
| T8 | Schema: `customers`, `orders`, `order_items`, `order_events`, `stock_plans`, `stock_levels`, `outbox`, `action_tokens`, `settings` keys (`customer_cancel`, `stock_mode`, cut-off, reminder delay, sell-through buffer) | Claude Code | `database-migration`, `order-domain-rules` | ⬜ |
| T9 | Contracts: cart, checkout request, order response, status page, account, outbox payloads | Claude Code | `api-endpoint` | ⬜ |
| T10 | Pure pricing estimate and quantity rules (per-lb estimate, step rounding, 90 % sell-through buffer) | Codex | `order-domain-rules`, `testing` | ⬜ |
| T11 | Email templates (received, confirmed, changed, declined, expired, cancelled) and Telegram message text, as pure render functions | Codex | `notifications-outbox` | ⬜ |

**Wave 2 (after T8, T9)**

| # | Task | Tool | Skills | Status |
|---|---|---|---|---|
| T12 | `orders` service: create (reprice from DB, reserve stock, outbox rows, one transaction), status transitions, confirm/decline/change/ready/picked-up, cancel per `customer_cancel`, expiry | Claude Code | `order-domain-rules`, `notifications-outbox`, `testing` | ⬜ |
| T13 | `stock` service: weekly pool vs per-stop (`stock_mode`), reservation and release, sold-out, low-stock alert | Claude Code | `order-domain-rules`, `testing` | ⬜ |
| T14 | Outbox sender in worker: Resend and Telegram adapters, retry backoff 1/5/15/60 min, `outbox.failed` alert; unconfirmed reminder; order expiry job | Claude Code | `notifications-outbox`, `testing` | ⬜ |
| T15 | Customer auth: 6-digit email code, sessions (60 days), guest-order linking by verified email; owner magic link with allowlist; rate limits on codes | Claude Code | `api-endpoint`, `testing` | ⬜ |
| T16 | API routes: `POST /orders`, `GET /orders/{number}?t=`, `/me/*`, `/admin/orders/{id}/confirm|decline`, token-link confirm pages (hash stored, 48 h, single use, POST only), `/internal/*` cron routes, Turnstile check, 5 orders per phone per day | Claude Code | `api-endpoint`, `testing` | ⬜ |

**Wave 3 (after T12–T16 merge)**

| # | Task | Tool | Skills | Status |
|---|---|---|---|---|
| T17 | Product page `/product/[slug]` with cut options and quantity stepper; cart `/cart` | Codex | `ui-page` | ⬜ |
| T18 | Checkout `/checkout`: location, slot picker, contact, note, Turnstile; order received `/order/[number]` | Codex | `ui-page` | ⬜ |
| T19 | Account pages: sign-in, profile, order history, order detail, cancel or call-to-cancel per setting | Codex | `ui-page` | ⬜ |
| T20 | Owner confirm page from email and Telegram link: pickup time, item availability toggles, Confirm or Decline | Codex | `ui-page` | ⬜ |
| T21 | Playwright end-to-end: browse, order, confirm, email received (Resend test mode) | Codex | `testing` | ⬜ |
| T22 | `/impeccable audit` on all new pages | Codex | `ui-page`, `impeccable` | ⬜ |
| T23 | Deploy to test, owner walkthrough, Telegram group and Resend domain set up | Gowtham + Owner | `release-deploy` | ⬜ |

## Step 4 · Admin console — ⬜ Not started

| # | Task | Tool | Skills | Status |
|---|---|---|---|---|
| T24 | Spec and task split; admin layout (sidebar, KPI cards, tables, toasts) in brand colours | Claude Code + Codex | `feature-development`, `ui-page` | ⬜ |
| T25 | Schema: `staff`, `staff_locations`, `location_prices`, `stock_entries`, `stock_movements`, `banners`, `integrations`; order `source`, `external_ref`, `idempotency_key` | Claude Code | `database-migration` | ⬜ |
| T26 | Staff auth and roles (owner, manager, staff) with location scoping | Claude Code | `api-endpoint` | ⬜ |
| T27 | Orders admin: filters, order page, Confirm, Change, Ready, Picked up, New order (phone, WhatsApp, walk-in) | Claude Code (service, API) + Codex (pages) | `order-domain-rules`, `ui-page` | ⬜ |
| T28 | Locations admin: edit, pickup rules, closed dates, Copy items from | Claude Code + Codex | `api-endpoint`, `ui-page` | ⬜ |
| T29 | Inventory: products, categories reorder, weekly stock grid, copy last week, Stock today +/−, Sold out, adjust and transfer | Claude Code + Codex | `order-domain-rules`, `ui-page` | ⬜ |
| T30 | Specials and per-location price overrides (`Settings > Prices`) | Claude Code | `order-domain-rules` | ⬜ |
| T31 | CSV import with preview, CSV export, barcode list and scanner lookup by PLU | Codex | `ui-page` | ⬜ |
| T32 | Customers list and detail, block option | Codex | `ui-page` | ⬜ |
| T33 | Banners: schedule, image upload (2 MB, resized), placement, reorder | Claude Code + Codex | `feature-development` | ⬜ |
| T34 | Settings page: `customer_cancel`, `stock_mode`, cut-off, reminder delay, notification targets, Zelle name | Codex | `ui-page` | ⬜ |
| T35 | Reports: overview KPIs, revenue chart 7/30/90 d, top products, CSV export | Claude Code + Codex | `api-endpoint`, `ui-page` | ⬜ |
| T36 | Integrations API (designed now, off by default): hashed API keys with scopes, `Idempotency-Key`, `external_ref` | Claude Code | `api-endpoint` | ⬜ |

## Step 5 · Launch hardening — ⬜ Not started

| # | Task | Tool | Skills | Status |
|---|---|---|---|---|
| L1 | Nightly `pg_dump` to Cloudflare R2 via GitHub Actions, 30-day retention; restore test | Claude Code + Gowtham | `release-deploy` | ⬜ |
| L2 | Sentry on web, api, worker | Claude Code | `incident-triage` | ⬜ |
| L3 | Gitleaks and Docker build on pull requests | Claude Code | `release-deploy` | ⬜ |
| L4 | Cloudflare DNS, proxy, Turnstile keys; domain registration | Gowtham + Owner | — | ⬜ |
| L5 | SEO: `LocalBusiness` structured data per location, Google Business Profile link | Codex | `ui-page` | ⬜ |
| L6 | Privacy note on checkout; confirm Render workspace allows a client production site | Gowtham | — | ⬜ |
| L7 | Owner training and runbook; `incident-triage` contacts filled in | Gowtham | `documentation` | ⬜ |
| L8 | Switch `SITE_ENV=production` on the real domain; go live | Gowtham | `release-deploy` | ⬜ |

## Later (deferred by ADR-0001)

Online payments module switched on · outbound webhooks · Telegram shortcuts (`/stock goat 40`) ·
Google Sheet stock import · scale labels · moving leftovers between stops automatically.

## Owner decisions still open

| Decision | Default until decided | Needed by |
|---|---|---|
| Prices for the 23 "Ask for price" items | Stay "Ask for price" | Step 2 review |
| Real pickup hours for Mesa and each truck stop | Demo placeholders | Step 2 review |
| Queen Creek, Tempe, Tucson addresses and whether active | Seeded as unconfirmed | Step 2 review |
| Which products are not sold on the truck | Every product at every location | Step 2 review |
| Order phone number for the site (currently a 786 number) | Current value | R2 |
| Customer self-cancel (`customer_cancel`) | `call_only` | Step 3 |
| Stock planning level (`stock_mode`) | Weekly pool | Step 3 |
| Order cut-off before each stop; reminder delay | TBD, settings | Step 3 |
| Show estimated total for per-lb items in confirmations | Yes | Step 3 |
| Alert email address and Telegram group members | TBD | Step 3 |
| Domain name | TBD | Step 5 |
| Brand check: green and gold primary, oxblood, saffron, cream secondary | As built | Step 2 review |
