---
name: order-domain-rules
description: Use when writing or changing anything about orders, order statuses, pickup slots and cut-offs, pricing estimates, stock reservation, cancellation, or the owner settings customer_cancel and stock_mode. Contains the business rules to enforce. Not for styling or message wording.
---

# Halalicious order and stock rules

These rules are enforced in `packages/core` services. UI and API only display or call them.

## Order lifecycle

```ts
const allowed = {
  pending:   ["confirmed", "declined", "expired", "cancelled"],
  confirmed: ["ready", "cancelled"],
  ready:     ["picked_up"],
} as const;
```

- New orders are `pending`. Only the owner confirms (and sets `pickup_at`) or declines.
- `expired`: worker moves `pending` orders whose slot has started without confirmation.
- Every status change writes an `order_events` row (type, actor, data, time) and the outbox rows
  for its messages, in the same transaction.
- Any other transition throws `INVALID_TRANSITION`.

## Pickup slots

- An order must reference an `open` slot whose `cutoff_at` is in the future (`SLOT_CLOSED` otherwise).
- Times stored in UTC, shown in `America/Phoenix`.
- On confirm, `pickup_at` must fall inside the slot window.

## Pricing

- Prices are integer cents from `products`, copied into `order_items` at order time
  (`unit_price_cents`, `name_snapshot`). Never use a price from the request.
- Per-lb lines: `line_est_cents = round(price_per_lb_cents × qty_lb)`; always labelled estimated.
- Quantity must be ≥ `min_qty` and a multiple of `step_qty` (for example 0.5 lb).
- Limit: 5 orders per phone per day; idempotency key prevents double submit.

## Stock

- Reserve in the same transaction as order creation; reject with `OUT_OF_STOCK` if
  `qty_available − qty_reserved` is below the requested quantity.
- Release on `declined`, `expired`, `cancelled`, and for lines marked unavailable at confirm.
- Manual `in_stock = false` always wins.
- Per-lb meat sells against `qty_available × sell_buffer` (default 0.9, a setting).

### Setting `stock_mode` (owner decision pending; default `weekly_pool`)

| Value | Rule |
|---|---|
| `weekly_pool` | `stock_levels.slot_id` is null; reserve from the week's level |
| `per_stop` | meat levels require `slot_id`; reserve from the order's slot level; groceries may stay pooled |

A change applies from the next published stock plan only.

## Cancellation

### Setting `customer_cancel` (owner decision pending; default `call_only`)

| Value | Customer may cancel online |
|---|---|
| `call_only` | Never; show call/text option |
| `pending_only` | While `pending` |
| `until_cutoff` | `pending`, or `confirmed` before the slot `cutoff_at` |

- Owner may cancel any order before `picked_up`, with a reason.
- Every cancel: status `cancelled`, stock released, `order.cancelled` outbox messages to customer and owner.

## Customers and accounts

- Customer matched by phone (E.164) for guest orders; account linked by verified email.
- Guest orders join an account only when the verified email matches.
- A customer can only read their own orders; anything else returns `NOT_FOUND`.

## Must-have tests for any change here

- [ ] Each allowed transition succeeds; each disallowed one throws
- [ ] Cut-off and closed slot rejected
- [ ] Price from request ignored
- [ ] Stock reserved and released on every exit path
- [ ] Both values of each setting covered
