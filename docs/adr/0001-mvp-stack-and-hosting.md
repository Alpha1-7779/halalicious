# ADR-0001: MVP stack, app shape and hosting

**Status:** Accepted · **Date:** 2026-11-29 · **Deciders:** Gowtham

## Context
Halalicious needs online pickup ordering with owner confirmation, stock, customer accounts and
promo banners. Small traffic, a non-technical owner, a low monthly budget, and the wish to move
hosts later without a rewrite.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| Square Online / Shopify | Fast, no code | No per-stop schedule, owner confirm flow or Qurbani shares |
| Full platform (K3s, Odoo, agents) | Reusable later | Far beyond the owner's needs; slow to first value |
| One TypeScript monorepo, Docker, managed host | Fits the needs, cheap, portable | We maintain the code |

## Decision
- TypeScript monorepo (pnpm): Next.js web, Hono api, worker, shared `core` (all business logic and
  database) and `contracts` (Zod).
- PostgreSQL with Drizzle migrations.
- One Dockerfile with `web`, `api`, `worker` and `all` targets; deploy the `all` image to Render
  (Starter web service + Postgres Basic) via GitHub Actions and GHCR.
- Notifications via an outbox table, sent by the worker (Resend email, Telegram).
- Owner-decision behavior behind settings (`customer_cancel`, `stock_mode`).

## Consequences
- Moving to Railway, Cloud Run or splitting into three services is a deploy change only.
- All rules are testable in `packages/core` without the UI.
- Cost about $15/month at launch.

## Revisit when
Traffic or team size needs separate scaling, or monthly hosting cost passes the owner's budget.
