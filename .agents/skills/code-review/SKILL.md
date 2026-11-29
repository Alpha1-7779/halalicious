---
name: code-review
description: Use when reviewing a pull request or your own diff before opening one in the Halalicious repo. A checklist for correctness, the golden rules, security, data safety and tests. Not for writing new features.
---

# Code review

Review against `AGENTS.md` golden rules first, then this list. Report findings ranked
**Blocker → Should fix → Nit**, each with file, line and a concrete fix.

## 1. Golden rules

- [ ] No database access outside `packages/core`
- [ ] No business rules in pages, components or route handlers
- [ ] Request/response shapes come from `packages/contracts`
- [ ] Money in integer cents; no floats in totals
- [ ] Prices and totals recomputed on the server
- [ ] Status changes only through `orders` service transitions
- [ ] Messages through the outbox, in the same transaction
- [ ] Owner-decision behavior behind `customer_cancel` / `stock_mode` settings
- [ ] No edits to merged migrations

## 2. Correctness

- [ ] Transactions wrap every multi-row change (order + items + stock + events + outbox)
- [ ] Time zone handled (UTC stored, Phoenix shown); cut-off comparisons use UTC instants
- [ ] Rounding of per-lb estimates is consistent
- [ ] Null and empty cases handled (no stops this week, sold out, no orders)
- [ ] Idempotent where the browser or worker can retry

## 3. Security and privacy

- [ ] Every `/me` and `/admin` route checks the session and role
- [ ] Customer can't reach another customer's data (returns 404)
- [ ] Tokens compared in constant time; only hashes stored
- [ ] No secrets or personal data in logs, errors, fixtures or commits
- [ ] Input validated with Zod before use; no string-built SQL
- [ ] Rate limits on sign-in codes and order creation

## 4. Tests and docs

- [ ] Tests cover rules, error paths and auth (see `testing` skill)
- [ ] `.env.example`, README or ADR updated if config or decisions changed
- [ ] Migration SQL reviewed (see `database-migration`)

## 5. Scope

- [ ] Diff does only what the PR says; no drive-by refactors
- [ ] New dependencies justified
- [ ] UI checked at 375 px with loading, empty and error states

Finish with a one-line verdict: **Approve**, **Approve with fixes**, or **Request changes**.
