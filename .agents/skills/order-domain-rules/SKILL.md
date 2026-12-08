---
name: order-domain-rules
description: Use when writing or changing anything about orders, order statuses, pickup slots and cut-offs, pricing estimates, stock reservation, cancellation, or the owner settings customer_cancel and the stock settings. Contains the business rules to enforce. Not for styling or message wording.
---

# Halalicious order and stock rules

These rules are enforced in `packages/core` services. UI and API only display or call them.

## Order lifecycle

```ts
const allowed = {
  pending:   ["confirmed", "declined", "expired", "cancelled"],
  confirmed: ["ready", "cancelled"],
  ready:     ["picked_up", "cancelled"], // cancel from ready: owner only
} as const;
```

- New orders are `pending`. Only the owner confirms (and sets `pickup_at`) or declines.
- `expired`: worker moves `pending` orders whose slot has started without confirmation.
- Every status change writes an `order_events` row (type, actor, data, time) and the outbox rows
  for its messages, in the same transaction.
- Any other transition throws `INVALID_TRANSITION`.

## Pickup slots

- An order must use an open slot: inside an owner-published window (ADR-0002), at or after now +
  `lead_minutes`, inside `days_ahead`, not on a closed date, not full (`max_per_slot` counts `pending`,
  `confirmed` and `ready` orders). Rechecked in the create transaction under a per-slot advisory lock:
  `SLOT_CLOSED` otherwise (`assertSlotOpen` in `services/locations.ts`).
- Cut-off = slot start minus the location's `lead_minutes`.
- Times stored in UTC, shown in `America/Phoenix`.
- On confirm, `pickup_at` must fall inside a published window that day (default: the requested slot).

## Pricing

- Prices are integer cents from `products` (an active special replaces the price), copied into
  `order_items` at order time (`unit_price_cents`, `name_snapshot`). Never use a price from the request.
  Per-location prices (`location_prices`) arrive with T30.
- `line_est_cents = round(unit_price_cents × qty)` (`lineEstimateCents`); "Ask for price" lines have no
  estimate and set `has_ask_for_price`.
- Quantity must be ≥ `min_qty`, a whole multiple of `step_qty`, at most 50 (`checkQty`); pc and pack whole.
- Limit: `orders_per_phone_per_day` (setting) per Arizona day; the `Idempotency-Key` makes a double tap one order.

## Stock (spec Rules 12-17, `services/stock.ts`)

- Weekly pools in `stock_entries` (scope `global` or one location); every change is a signed
  `stock_movements` row; what is left is computed, never stored.
- A line draws from the location's pool for the slot's stock week (`stock_week_start`), else the global
  pool, else it is untracked: `untracked_products` = `available` sells it, `unavailable` refuses it.
- Hold in the same transaction that creates the order (`holdLine`); `OUT_OF_STOCK` if too little is left.
  Confirm turns the hold into a deduct (`deductHeld`); decline, expiry, cancel and lines marked unavailable
  release it (`releaseLines`). Both are safe to run twice.
- Sold out always wins. Per-lb pools sell `sell_through_pct` of their weight.
- Lock pools in id order (`lockPoolsForProducts`, `lockPoolsOfLines`) before touching several, so two
  transactions never deadlock.

## Cancellation

### Setting `customer_cancel` (default `call_only`; read at the moment of the cancel)

| Value | Customer may cancel online |
|---|---|
| `call_only` | Never; show call/text option |
| `pending_only` | While `pending` |
| `until_cutoff` | `pending`, or `confirmed` before the slot `cutoff_at` |

- Owner may cancel any order before `picked_up` (pending, confirmed or ready), with a reason: the owner always
  has a way to stop an order (decided 2026-12-08). Customers never cancel a `ready` order online.
- Every cancel: status `cancelled`, stock released, `order.cancelled` outbox messages to customer and owner.

## Customers and accounts

- Customer matched by phone (E.164) for guest orders; account linked by verified email.
- Each order keeps the name and email typed for it (`orders.customer_name`, `customer_email`); its messages go
  there. A guest checkout never replaces an email already stored on the customer.
- Guest orders join an account only when the verified email matches.
- A customer can only read their own orders; anything else returns `NOT_FOUND`.

## Must-have tests for any change here

- [ ] Each allowed transition succeeds; each disallowed one throws
- [ ] Cut-off and closed slot rejected
- [ ] Price from request ignored
- [ ] Stock reserved and released on every exit path
- [ ] Every value of each setting covered
