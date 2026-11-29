---
name: notifications-outbox
description: Use when adding or changing an email, a Telegram alert, a reminder, or any worker job (outbox sender, unconfirmed-order nudge, order expiry). Explains the outbox pattern, retries and message rules. Not for in-page UI messages.
---

# Notifications and worker jobs

Messages are never sent inside a web request. A business change writes outbox rows in the same
transaction; the worker sends them and retries failures.

## Flow

1. Service changes state (for example `orders.confirm`) and inserts `outbox` rows:
   `event_type`, `channel` (`email` | `telegram`), `recipient`, `payload` (json), `status = pending`,
   `next_attempt_at = now()`.
2. After commit the api may trigger an immediate send attempt (best effort).
3. Worker (`runScheduledJobs`) picks due rows with `FOR UPDATE SKIP LOCKED`, sends, marks `sent`.
4. On failure: `attempts += 1`, backoff 1, 5, 15, 60 minutes, then `failed` and a Telegram alert to the developer.

Sending must be **idempotent**: a row is sent at most once even if two workers run.

## Events and recipients (current set)

| Event | Customer | Owner |
|---|---|---|
| `order.created` | Email: received, not yet confirmed | Email + Telegram with Confirm/Decline links |
| `order.confirmed` | Email: pickup time, map, `.ics` | — |
| `order.changed` | Email: changed items, new estimate | — |
| `order.declined` | Email with reason | — |
| `order.cancelled` | Email | Email + Telegram |
| `order.expired` | Email | — |
| `order.unconfirmed` | — | Telegram reminder |
| `stock.low` | — | Telegram |

## Writing messages

- Templates in `emails/` (React Email). Plain, short sentences; the order number in the subject.
- Every per-lb total says "estimated; final price by weight at pickup".
- Confirm/Decline links carry single-use action tokens (store only the SHA-256 hash, 48 h expiry).
  Links open a page with a button; nothing changes on GET.
- Telegram: one-line summary + URL buttons. No customer email address in Telegram.
- Times in `America/Phoenix` with the day name ("Sat Nov 28, 11:30am").

## Worker jobs

- Each job is a function in `packages/core/src/jobs/` called by `runScheduledJobs`.
- Must be safe to run twice in a row and safe when the database is down (log and return).
- Works in both `WORKER_MODE=loop` and `once`.

## Tests

- [ ] Service writes the expected outbox rows in the same transaction
- [ ] Sender marks sent, retries with backoff, gives up after the last attempt
- [ ] Two concurrent passes never double-send
- [ ] Template renders with sample data (snapshot)

Use fakes for Resend and Telegram in tests; never call real services.
