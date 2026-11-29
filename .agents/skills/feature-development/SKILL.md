---
name: feature-development
description: Use when building any new feature or user-facing change in the Halalicious app (a page, an endpoint, a business rule, an admin screen). Walks the end-to-end slice from spec to PR and tells you which other skills to load. Not for pure refactors, dependency bumps or production incidents.
---

# Feature development (end-to-end slice)

Build every feature as one vertical slice through all layers, in this order. Each step names the
skill to load for detail.

## 0. Understand before coding

1. Find the feature in the design doc and any ADR in `docs/adr/`. Quote the relevant rules in your plan.
2. If there is no spec, write one from `.agents/templates/feature-spec.md` and stop for approval when
   the change is larger than one screen or one endpoint.
3. Check whether the feature depends on an **owner decision** (cancel policy, stock mode, cut-off times).
   If so, build it behind a setting with the documented default. Never pick for the owner.
4. Write a short plan: files to touch per package, tests to add, open questions.

## 1. Data (`packages/core/src/db`)

Load `database-migration` if the schema changes. Add tables or columns, generate the migration,
review the SQL.

## 2. Contract (`packages/contracts`)

Add Zod schemas for every request and response. Export inferred types. Money as `Cents`,
dates as ISO strings.

## 3. Business logic (`packages/core/src/services/<area>.ts`)

- One service module per area: `catalog`, `schedule`, `orders`, `stock`, `customers`, `notify`,
  `promotions`, `auth`.
- Pattern for every write: validate input (Zod) → check actor and permissions → one transaction →
  write `order_events` / outbox rows when relevant → return a result object.
- Throw typed domain errors (`SLOT_CLOSED`, `OUT_OF_STOCK`, `INVALID_TRANSITION`, `FORBIDDEN`, …).
- Load `order-domain-rules` for anything about orders, stock, slots or cancel.
- Load `notifications-outbox` if the feature sends a message.

## 4. API (`apps/api`)

Load `api-endpoint`. Thin route: parse with the contract, call the service, map errors to HTTP.

## 5. UI (`apps/web`)

Load `ui-page`. Server components read through the server-side api client; forms post through
server actions that call the api. Mobile-first.

## 6. Tests

Load `testing`. Minimum: service tests for every rule and error path, api route tests for auth and
validation, and a UI test for the main happy path once Playwright is set up.

## 7. Finish

1. `pnpm typecheck && pnpm test && pnpm build`.
2. Update `.env.example`, README, design notes or an ADR (`.agents/templates/adr.md`) if behavior,
   config or a decision changed.
3. Load `code-review` and review your own diff.
4. Open a PR with `.agents/templates/pr-description.md`. List open questions for the owner separately.

## Slice checklist

- [ ] Spec or design reference quoted
- [ ] Owner-decision points behind settings
- [ ] Schema + migration (if needed)
- [ ] Contracts
- [ ] Service with rules and typed errors
- [ ] API route
- [ ] UI
- [ ] Tests for rules, errors and auth
- [ ] Docs / `.env.example` / ADR
- [ ] Self-review done, PR opened
