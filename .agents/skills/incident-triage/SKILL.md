---
name: incident-triage
description: Use when something is wrong in production for Halalicious (site down, orders failing, emails or Telegram alerts not arriving, wrong stock, slow pages). Gives severity, first checks per symptom, communication and follow-up. Not for planned changes.
---

# Incident triage

Goal: protect orders first, then find the cause. The owner relies on the site on truck days
(Friday to Sunday), so treat those days as higher severity.

## 1. Severity

| Level | Examples | Response |
|---|---|---|
| SEV1 | Site down; orders cannot be placed; orders lost | Now; tell the owner to take orders by phone/WhatsApp |
| SEV2 | Owner not getting alerts; confirmations not sent; wrong stock | Within the hour |
| SEV3 | Cosmetic, one page slow, admin glitch with a workaround | Next working day |

## 2. First checks by symptom

| Symptom | Check |
|---|---|
| Site down | Render service status and Events; `GET /health`; last deploy time; Render Postgres status |
| Footer says "api unavailable" | Render logs for the api process; `API_SERVICE_TOKEN` set; supervisor restarts |
| Orders fail at checkout | Logs for `SLOT_CLOSED`/`OUT_OF_STOCK` vs 500s; Turnstile keys; database connections |
| No owner alerts / emails | `outbox` rows stuck in `pending` or `failed`; worker logs; Resend dashboard; Telegram bot token and chat id |
| Wrong stock | `stock_levels` vs open reservations; recent plan publish; `stock_mode` setting |
| Slow | Render metrics (CPU, memory); slow queries; Postgres plan limits |

Recent deploy + new errors → **roll back first** (see `release-deploy`), investigate after.

## 3. Communicate

- SEV1/SEV2: message the owner within 15 minutes: what customers see, the workaround, next update time.
- Keep a timeline (time, what was seen, what was done).

## 4. Fix safely

- Prefer rollback or a setting change over a hot fix.
- Data fixes in production only by a human, with a written SQL statement reviewed by a second person,
  wrapped in a transaction, after a backup.
- Agents may read logs and code and draft fixes; agents never run production SQL.

## 5. Follow-up

- Write an RCA with `.agents/templates/rca.md` within 2 days for SEV1/SEV2.
- Add a test that would have caught it, and a runbook entry if the fix was manual.
