# Feature spec: Steps 3 + 4 — online ordering and the owner admin console

**Status:** Draft for approval 2026-12-07 · **Owner decision needed:** No to start (every owner choice is a
setting with a default, editable in admin) · **Design doc:** "Halalicious MVP — Architecture & Design"
(sections Order flow, Stock and admin console, Customer accounts, Cancelling an order, Notifications, Owner
admin and security, Promotions and banners, API design, Data model) · **Decision records:** ADR-0001, ADR-0002,
[ADR-0003](../adr/0003-sign-in-with-email-codes.md) · **Deadline:** Fri 2026-12-18 (schedule in the project tracker)

Where this spec and the design doc differ, this spec wins, and says why in "Changes from the design doc".

## Problem
Customers can browse but not order; they still order by WhatsApp or phone, and the owner types nothing into
any system, so he has no order list, stock count or history. The owner also cannot change prices, pickup times,
the seasonal sale or anything else without a developer.

## Outcome
A customer orders for pickup in about two minutes on a phone, without an account. The owner gets each order by
Telegram and email, confirms it in two taps, and runs the business from an admin console: orders from every
channel, pickup times, stock, prices and specials, banners, the seasonal sale, customers, staff and settings.

## User stories
- As a customer, I add items with cut options and ½ lb steps, pick a published pickup day and time, and place an
  order without paying online.
- As a customer, I get an email when my order is received, confirmed, changed, declined, expired or cancelled.
- As a customer, I can sign in with a code sent to my email to see my orders and check out faster.
- As the owner, I get a Telegram alert and an email for every new order and confirm or decline it in two taps.
- As the owner, I publish each week's pickup days and times per location and copy last week's.
- As the owner, I set weekly stock, see what is held and sold, and never oversell.
- As the owner, I change prices, specials, settings, banners and the seasonal sale from my phone.
- As the owner, I enter phone, WhatsApp and walk-in orders so every sale is in one list and in the reports.
- As the owner, I add staff with a role and the locations they work.

## Settings (owner decides in admin; defaults until he does)
All of these are rows in `settings`, validated by a Zod contract, editable in **Admin → Settings**. Golden rule
12: no choice is hard-coded.

| Setting | Values | Default |
|---|---|---|
| `customer_cancel` | `call_only` · `pending_only` · `until_cutoff` | `call_only` |
| `stock_default_scope` | `global` · `location` (scope pre-filled for new weekly stock rows; each row can differ) | `global` |
| `stock_week_start` | `mon` … `sun` (first day of the weekly stock grid, Arizona time) | `mon` (confirm with owner) |
| `stock_week_end` | `carry_over` · `reset` | `carry_over` |
| `untracked_products` | `available` · `unavailable` (a product with no stock row this week) | `available` |
| `cross_location_requests` | on · off ("Available on request" when another location has stock) | on |
| `sell_through_pct` | 50–100, share of a per-lb stock row that can be sold | 90 |
| `low_stock_lb` / `low_stock_count` | thresholds for the Telegram low-stock alert | 8 lb / 3 |
| `confirm_reminder_minutes` | minutes a pending order waits before the owner is nudged | 60 |
| `show_estimates` | on · off: estimated totals for per-lb items in emails | on |
| `orders_per_phone_per_day` | 1–20 | 5 |
| `notify_emails` | list of addresses for owner alerts | `OWNER_EMAILS` env |
| `telegram_enabled` | on · off | on when `TELEGRAM_*` env set |
| `zelle_name` | text shown at checkout | empty ("Zelle: set in admin") |
| `online_payments` | off (module built, no provider enabled) | off |
| `seasonal_sale`, `announcement` | from Step 2b | Step 2b seed |

**Guardrails** (agreed 2026-12-07):
1. **Forward only.** A change applies to what happens next. `customer_cancel` is checked at the moment a
   customer cancels; a stock scope change applies from the next week's rows; existing orders never move.
2. **History.** Every settings change writes `settings_history` (key, old value, new value, staff id, time),
   shown on the Settings page.
3. **Phone always works.** Whatever the setting, the order page shows "Call or text <phone>", and the owner can
   cancel any order before pickup from admin.

## Rules

### Orders
1. **Statuses** (`order-domain-rules`): `pending` → `confirmed` | `declined` | `expired` | `cancelled`;
   `confirmed` → `ready` | `cancelled`; `ready` → `picked_up` | `cancelled` (owner only: the owner can cancel any
   order before pickup, decided 2026-12-08; customers cancel only per `customer_cancel`). Owner-entered orders: phone/WhatsApp start
   `confirmed`, walk-in starts `picked_up`. Any other change throws `INVALID_TRANSITION`.
2. Every status change writes an `order_events` row (type, actor, data) and its outbox rows **in the same
   transaction**.
3. **Repricing** (golden rule 6): the server ignores prices from the browser and reloads each product. Unit price
   = the location override (`location_prices`) if one exists, else the global price; an active special replaces
   it (Step 2 rule). `unit_price_cents` and `name_snapshot` are copied into `order_items`.
4. **Estimate:** per-lb line = `round(unit_price_cents × qty)`, integer cents; pc/pack = price × qty. "Ask for
   price" lines are orderable, excluded from the estimate and marked "priced at pickup". Every email says the
   final total is set when weighed at pickup.
5. **Quantity:** ≥ `min_qty` and a whole multiple of `step_qty` (½ lb for lb; 1 for pc/pack); max 50 per line.
6. **Options:** only groups the product offers, only listed choices; anything else → 400 `VALIDATION`.
7. **Pickup slot:** must be inside a published window (ADR-0002), at or after now + `lead_minutes`, inside
   `days_ahead`, not on a closed date, and not full: `max_per_slot` counts `pending` + `confirmed` + `ready`
   orders for that slot. Checked again inside the create transaction → `SLOT_CLOSED` (409).
8. **Cut-off** = the slot start minus the location's `lead_minutes`. Used for ordering and for `until_cutoff`.
9. **Abuse limits:** Cloudflare Turnstile on checkout and sign-in; `orders_per_phone_per_day`; an
   `Idempotency-Key` per checkout so a double tap creates one order.
10. **Expiry:** a `pending` order whose slot start has passed becomes `expired` (worker job).
11. **Location snapshot:** orders copy location name and address; editing or deleting a location never changes
    order history.

### Stock (design doc "Stock and admin console", replacing its older stock plan)
12. The owner sets stock per product per week (Mon–Sun, Arizona) on one grid: scope `global` or a location,
    count, weight per piece, cost per lb. Every change is a `stock_movements` row; available = sum of movements.
13. **Hold, then deduct** (golden rule 9): creating an order holds its quantity in the same transaction;
    confirming deducts it; decline, expiry, cancel or an unavailable line releases it. Per-lb rows sell
    `sell_through_pct` of their weight.
14. Not enough stock at create → `OUT_OF_STOCK` (409) for that line, unless `cross_location_requests` is on and
    another location has it: then the line is accepted as "Available on request" and flagged for the owner.
15. At confirm, a flagged or since-sold-out line offers **Take from <location>**, **Sell anyway** (logged
    override, pool may go negative) or **Remove item**. Flagged orders get no one-tap Confirm in Telegram.
16. Customers see **In stock**, **Low**, **Available on request** or **Sold out**, never counts. A manual Sold out
    switch always wins.
17. Actual weight can be entered at pickup; the difference is a stock movement.

### Accounts and access (ADR-0003)
18. Customers sign in with a 6-digit email code (10 min), stay signed in 60 days; guest checkout always works.
    Code requests: 3 per email per 10 min, 10 per IP per hour, Turnstile.
19. Guest orders join an account only when the signed-in, verified email matches; phone alone never links.
20. Every `/me` query is filtered by the signed-in customer; another customer's order → 404.
21. Staff (owner, manager, staff) sign in with an email code into a **separate** staff session (30 days). A
    customer session can never open admin. The first owner comes from `OWNER_EMAILS`; after that the owner adds
    staff in admin and can disable a login at once.
22. Roles: **owner** everything; **manager** orders, stock, inventory, specials, banners, sees cost, no staff or
    settings; **staff** orders and stock counts for their assigned locations, no cost or price editing. Checked
    in core services, not only in routes.
23. **Action tokens** in owner email and Telegram: 32 random bytes, only the SHA-256 hash stored, 48 h, single
    use, the change happens only on POST (email scanners cannot confirm), already-handled orders change nothing.

### Notifications (`notifications-outbox`)
24. Every message is an outbox row written in the same transaction as the change; the worker sends it after
    commit and retries after 1, 5, 15 and 60 minutes; after the last failure `outbox.failed` goes to the
    developer's Telegram. Resend and Telegram are never called from a request (golden rule 8).
25. Events: see Messages. Telegram buttons are URL buttons to the confirm page (no Telegram webhook).

### Payments
26. Pay at pickup only. Checkout shows "Pay at pickup: card, cash, Venmo or Zelle (<zelle_name>)". On Picked up
    the owner may record the method (Toast, Odoo POS, cash, Venmo, Zelle, other). A `payments` service interface
    exists with only `pay_at_pickup` enabled; `online_payments` stays off.

### Admin console
27. Layout: left sidebar with badge counts, breadcrumb, global search (orders, customers, products), KPI cards,
    sortable/filterable tables, toasts, in the Step 2b demo colours. Phone-first: every admin task works at 390 px.
28. Every admin write goes through a core service with the role check, writes `order_events` or
    `settings_history` where relevant, and refreshes the storefront cache for what changed.

## Scope
**In:** everything in tracker tasks T8–T36 as specified here, plus the "Publish pickups" screen (ADR-0002) and the
seasonal-sale form (T34a).

**Out (later):** online payment providers; Telegram commands (`/stock goat 40`); Google Sheet import; outbound
webhooks; scale labels; SMS/WhatsApp/Google sign-in; emailing promos; banner click counts; automatic leftover
moves between locations. Integrations API ships **switched off** (T36).

## Changes from the design doc
| Design doc says | This spec | Why |
|---|---|---|
| One Next.js app with route handlers and server actions calling services | Hono api (`apps/api`) + Next.js web calling it with the service token; web server actions call the api | ADR-0001 and the code as built; golden rule 1 |
| Owner magic link; `admins` table | Email code for staff too, `staff` table with roles | Design doc's later "Staff roles" section; one sign-in method (ADR-0003) |
| `stock_plans` / `stock_levels`, `stock_mode` per week | `stock_entries` / `stock_movements`, scope per row, `stock_default_scope` setting | Design doc's later "Stock and admin console" section replaces the older plan |
| Slots from weekly hours | Slots from owner-published windows | ADR-0002 |
| Render cron every 5 minutes | Existing worker loop (`WORKER_INTERVAL_SECONDS`) | Already built and running in the all-in-one image |

## Data changes
New migrations only (never edit 0000–0003). All money in integer cents, weights `numeric`, times UTC.

| Table | Key columns |
|---|---|
| `customers` | id, name, phone (E.164, unique), email, user_id (null for guests), preferred_location_id, preferred_cuts jsonb, marketing_opt_in, blocked_at |
| `order_number_counters` | year (PK), last_value — one row per year, locked and incremented in the create transaction |
| `orders` | id, number (text, unique, `YY-NNNN`, e.g. `26-0001`), public_token, customer_id, location_id + name/address snapshot, requested_slot_at, pickup_at, status, source (web, phone, whatsapp, walk_in, pos, api), payment_status (unpaid, paid_at_pickup, paid_online, refunded), payment_method, est_total_cents, customer_note, owner_note, idempotency_key (unique), created_by_staff_id, integration_id, external_ref (unique per integration), created_at, confirmed_at |
| `order_items` | id, order_id, product_id, name_snapshot, unit, qty numeric, unit_price_cents, options jsonb, line_est_cents (null for Ask for price), availability (ok, changed, unavailable), fulfilled_from_location_id, stock_override, stock_note, actual_weight_lb |
| `order_events` | id, order_id, type, actor (customer, staff id, system, token), data jsonb, at |
| `outbox` | id, event_type, channel (email, telegram), recipient, payload jsonb, status (pending, sent, failed), attempts, next_attempt_at, last_error, created_at, sent_at |
| `action_tokens` | id, order_id, action (confirm, decline), token_hash, expires_at, used_at |
| `stock_entries` | id, product_id, week_start, scope (global, location), location_id, count, weight_per_count_lb, cost_per_lb_cents, sold_out, created_by |
| `stock_movements` | id, entry_id, order_item_id, qty, reason (set, hold, release, deduct, transfer, override, adjust, waste, actual_weight), staff_id, note, created_at |
| `location_prices` | location_id, product_id, price_cents, special_price_cents |
| `staff`, `staff_locations` | name, email, role (owner, manager, staff), active; assigned locations |
| Better Auth tables | customer `user`/`session`/`verification` and staff `staff_session`/`staff_verification` (ADR-0003) |
| `banners` | headline, body, image key, cta_label, cta_target, placement, audience, location_ids, starts_at, ends_at, priority, theme, status |
| `images` | id, r2 keys per width (400/800/1600 WebP), alt, uploaded_by, created_at (products, banners, sale) |
| `settings_history` | key, old_value, new_value, staff_id, changed_at |
| `integrations` | name, key_hash, scopes, active (T36, off) |
| `payments` | unused until online payment (module only) |

## API changes (all `/api/v1`, Zod contracts, service token from web)
| Area | Routes |
|---|---|
| Checkout | `POST /orders` (Turnstile, Idempotency-Key) · `GET /orders/{number}?t=` · `GET /locations/{id}/slots` (Step 2b) · `GET /catalog` adds availability state |
| Customer auth | Better Auth email-OTP send / verify / sign-out under `/auth/*` |
| Me | `GET/PATCH/DELETE /me` · `GET /me/orders` · `GET /me/orders/{number}` · `POST /me/orders/{number}/reorder` · `POST /me/orders/{number}/cancel` |
| Owner actions by token | `GET/POST /admin/orders/{id}/confirm?t=` · `POST /admin/orders/{id}/decline?t=` |
| Admin (staff session, role checked) | orders (list, detail, confirm, change, decline, cancel, ready, picked-up, `POST /admin/orders` new order) · `/admin/locations` (+ copy-items, pickup windows publish, copy last week, closed dates) · `/admin/products`, categories, CSV import preview/apply, export, barcodes · `/admin/stock?week=` grid, copy-last-week, adjust, Stock today, sold out · `/admin/prices/{locationId}` · `/admin/specials` · `/admin/banners` · `/admin/uploads` (R2) · `/admin/customers` (+ block) · `/admin/staff` · `/admin/settings` (+ history, seasonal sale) · `/admin/reports/summary?range=`, export |
| Internal | none needed: the worker calls core directly |
| Integrations (off) | `POST /integrations/orders`, `PATCH /integrations/orders/{externalRef}`, `GET /integrations/stock`, `/catalog` by PLU; API key + scopes + Idempotency-Key |

## UI changes
**Customer:** product sheet or page (options, −/+ from ½ lb, estimate), cart (Zustand + localStorage, repriced at
checkout), checkout (location, pickup day/time from `/pickup-days` and `/slots`, name, phone, email, note,
Turnstile, pay-at-pickup note), order received/status page (`?t=`), sign-in, profile, order history and detail,
cancel or "Call or text" per `customer_cancel`.

**Owner (token page):** confirm page from email/Telegram: pickup time, location change, line availability and
stock choices, Confirm or Decline.

**Admin (`/admin`):** Overview, Orders (+ New order), Locations (+ Publish pickups, Copy last week), Inventory
(Products, Categories, Weekly stock, Stock today, Specials, Import/export, Barcodes), Customers, Staff, Banners,
Settings (business rules, notifications, prices, seasonal sale, history), Reports. Empty owner-set values read
"… set in admin". Loading, empty, error states everywhere; checked at 390 px.

## Messages
| Event | To | Channel |
|---|---|---|
| order.created | customer | email "Order #1042 received", not yet confirmed |
| order.created | owner | email (Confirm/Decline buttons) + Telegram (Confirm/Decline or Review if flagged) |
| order.confirmed | customer | email: time, address, map, items, estimate, pay options, `.ics` |
| order.changed | customer | email: what changed, new estimate |
| order.declined | customer | email: reason, reorder or call |
| order.cancelled | customer + owner | email; Telegram to owner |
| order.expired | customer | email |
| order.unconfirmed | owner | Telegram after `confirm_reminder_minutes` |
| stock.low | owner | Telegram "Goat: 8 lb left this week" |
| outbox.failed | developer | Telegram, separate chat (`TELEGRAM_DEV_CHAT_ID`) |

## Acceptance criteria
- [ ] The first order of 2026 is `#26-0001`; two orders placed at the same moment get consecutive numbers; the
      first order of 2027 is `#27-0001`.
- [ ] A guest orders 1½ lb goat (curry cut) + 1 pack at Chandler Sat 10:30; the order is `pending`, the estimate
      uses database prices, 1.5 lb is held, and three outbox rows exist, all in one transaction.
- [ ] A browser-sent price is ignored; a quantity of 1.25 lb → 400; a full or unpublished slot → 409 `SLOT_CLOSED`.
- [ ] Double-tapping Place order creates one order (Idempotency-Key); the 6th order from a phone that day → 429.
- [ ] Owner taps Confirm in Telegram → confirm page → POST confirms, stock is deducted, customer gets the
      confirmation email with `.ics`; reopening the link changes nothing.
- [ ] A pending order past its slot start becomes `expired`, releases its hold and emails the customer.
- [ ] With `customer_cancel = call_only` the customer sees only "Call or text"; switching it to `pending_only`
      shows Cancel on pending orders only; each switch appears in settings history.
- [ ] A customer session calling `/admin/*` → 401; staff with role `staff` cannot open prices or settings and sees
      only assigned locations; another customer's order number → 404.
- [ ] Resend down: the order still saves; the email is retried at 1, 5, 15, 60 min, then `outbox.failed` alerts.
- [ ] Owner publishes Chandler Sat 10–16 in admin; the store page offers it; Copy last week fills next week.
- [ ] A 6 MB phone photo uploaded as a banner is stored in R2 as WebP 400/800/1600 px, each under 300 KB.
- [ ] Owner edits the seasonal sale in admin; the site shows it at once; the change is in settings history.
- [ ] Every page passes `/impeccable audit` at 390 px in both colour schemes; `pnpm check:agents && pnpm
      typecheck && pnpm test && pnpm build` pass; Playwright covers browse → order → confirm.

## Delivery
Task numbers and days are in the project tracker ("Delivery schedule"): T8–T36, Mon 12-07 to Fri 12-18. Each task
ends with its test cases in the tracker's `test-cases/` folder and a PR reviewed by the other agent.

## Dependencies to add (justified in each PR)
`better-auth` (sign-in, ADR-0003) · `resend` (email) · `@react-email/components` (email templates) · `sharp` (image
resize; already allowed to build in `pnpm-workspace.yaml`) · `@aws-sdk/client-s3` (R2 is S3-compatible) ·
`zustand` (cart) · `@playwright/test` (end-to-end). Turnstile and Telegram use `fetch`, no package.

## Decisions (2026-12-07)
1. **Order numbers** carry a year prefix and restart each year: `#26-0001`, `#26-0002`, … `#27-0001`. Allocated
   inside the create transaction from a per-year counter, so numbers never repeat or skip under concurrent
   orders. Shown to customers and in admin; `public_token` (not the number) unlocks the status page.
   - **Which year:** the **Arizona** calendar year when the order is created (UTC−7, no DST). An order placed at
     11:30 PM on Dec 31 Arizona time is `26-…` even though it is already Jan 1 in UTC.
   - **Capacity:** four digits are zero-padded (`0001`–`9999`); order 10 000 in a year simply becomes
     `26-10000` (the format is `YY-` plus four or more digits), so numbers never run out or wrap.
2. **Stock week start** is a setting, `stock_week_start` (`mon` … `sun`), default `mon` (design doc), to be
   confirmed with the owner at the walkthrough.
3. **Developer alerts** (`outbox.failed`, worker errors) go to a separate Telegram chat set by
   `TELEGRAM_DEV_CHAT_ID`, so the owner's order group stays clean. Unset = logged only.
   - **If the developer alert itself fails** (Telegram down, bad chat id), it is not queued or retried: the
     worker writes one `error` log line (`dev alert failed`, with the original outbox id and event type, never
     message content) and moves on. This keeps a broken alert channel from creating an alert loop; the log is
     the record.

4. **No secret links in the outbox** (2026-12-08, from the #33 review). Outbox rows store a snapshot and the
   order id, never a token or a token link; the worker builds links at send time and passes them to the
   templates in memory only. Payloads and provider error bodies are never logged.
   - **Owner Confirm/Decline:** the worker creates the action token when it sends the message (only the
     SHA-256 hash is stored; 48 h from sending, single use, POST only, Rule 23). A retry after a failed send
     creates a new token. Already-handled orders change nothing.
   - **Customer status link:** the token is an HMAC of the order id with a server secret
     (`ORDER_LINK_SECRET`, added in T12), so it is never stored, every email for the order carries the same
     working link, and an idempotent checkout retry returns it too. `orders.public_token_hash` keeps its hash
     for lookup. Rotating the secret invalidates old status links (signed-in customers still see their orders).
   - **Telegram:** owner payloads for Telegram have no customer email field; a flagged order renders only a
     Review link (admin sign-in), never a one-tap Confirm.

## Open questions
1. Owner: which day does his stock week start? (default Monday until he says)
