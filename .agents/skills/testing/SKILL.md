---
name: testing
description: Use when writing, fixing or reviewing tests in the Halalicious repo (Vitest unit and service tests, Hono route tests, Playwright end-to-end), or when deciding what must be tested for a change. Not for production debugging.
---

# Testing

## Where tests live

| Layer | Tool | Location | Example |
|---|---|---|---|
| Pure helpers, contracts | Vitest | next to the file, `*.test.ts` | `packages/contracts/src/index.test.ts` |
| Services (business rules) | Vitest + real Postgres | `packages/core/src/**/*.test.ts` | order transitions, stock |
| API routes | Vitest + `app.request()` | `apps/api/src/**/*.test.ts` | `apps/api/src/app.test.ts` |
| User flows | Playwright | `apps/web/e2e/` (from Step 3) | checkout, owner confirm |

Run: `pnpm test` (all), `pnpm --filter @halalicious/core test` (one package).

## Rules

- Test **behavior and rules**, not implementation details.
- Service tests use a real Postgres (`docker compose up -d postgres`, separate `halalicious_test`
  database), run migrations once, and wrap each test in a transaction that is rolled back.
- Never call Resend, Telegram or Turnstile for real; inject fakes.
- Freeze time for anything about cut-offs, expiry or tokens (`vi.useFakeTimers()` / `vi.setSystemTime`).
- Test data: invented names, `@example.com`, phones `+1480555 01xx`. Builders in `test/factories.ts`.
- One assertion idea per test; names read as sentences ("rejects an order after the slot cut-off").
- A bug fix starts with a failing test.

## What every change needs

| Change | Minimum tests |
|---|---|
| New business rule | Allowed path, each rejected path, boundary values |
| New endpoint | Happy path, auth failure, validation failure, cross-customer access |
| New setting | Every value of the setting |
| New message | Outbox rows written; template renders |
| UI flow | Playwright happy path at a 375 px viewport (once Playwright is set up) |

## Before pushing

`pnpm typecheck && pnpm test && pnpm build` must all pass. CI runs the same commands.
