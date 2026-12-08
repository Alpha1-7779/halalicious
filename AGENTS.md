# AGENTS.md — rules for AI coding agents

Read this file before any change. It applies to every agent (Codex, Claude Code, Cursor, Copilot)
and to humans. Task-specific workflows live in `.agents/skills/` (the only place to edit skills; `.claude/skills/`
is a generated copy); templates in `.agents/templates/`.

## What this is

Online ordering web app for **Halalicious Meats** ("Meat on Wheels"), a Zabiha halal meat truck in
the Phoenix area. Customers browse the weekly truck schedule and catalog, place pickup orders, and
the owner confirms each order and sets the pickup time. Payment happens at pickup.

Design source of truth: the "Halalicious MVP — Architecture & Design" doc (link in `docs/adr/README.md`).
Decisions are recorded as ADRs in `docs/adr/`.

## Stack

TypeScript everywhere · pnpm workspaces · Node 24 · Next.js (App Router, Tailwind, shadcn/ui) ·
Hono API · Drizzle ORM + PostgreSQL · Zod · Vitest · Docker · GitHub Actions · Render.

```
apps/web            Next.js storefront + owner admin (public)
apps/api            Hono REST /api/v1, auth, migrations (private)
apps/worker         Outbox sender, reminders, order expiry
packages/core       ALL business logic and database access
packages/contracts  Zod schemas shared by web and api, money and time helpers
```

## Golden rules (never break these)

1. **Apps never touch the database.** Only `packages/core` imports Drizzle or `pg`. Apps call core services.
2. **Business rules live in core services**, not in pages, route handlers or components.
3. **Contracts first.** Every request and response shape is a Zod schema in `packages/contracts`.
4. **Money is integer cents.** Never floats. Format only at the edge with `formatUsd`.
5. **Time is stored in UTC and shown in `America/Phoenix`** (no daylight saving).
6. **Never trust prices or totals from the browser.** Reprice from the database on every order.
7. **Order status changes only through `orders` service functions** that enforce the allowed transitions.
8. **Notifications go through the outbox table**, written in the same transaction as the change. Never call Resend or Telegram inline from a request.
9. **Stock is reserved in the same transaction that creates the order** and released on decline, expiry or cancel.
10. **Never edit a migration that has been merged.** Add a new one.
11. **No secrets in code, tests, fixtures or logs.** Use environment variables; add new ones to `.env.example`.
12. **Owner-decision features stay behind settings** (`customer_cancel`, `stock_mode`). Do not hard-code a choice.

## Commands

```bash
pnpm install
pnpm dev                          # web :3000, api :4000, worker
pnpm typecheck                    # must pass
pnpm test                         # must pass
pnpm build                        # must pass
pnpm db:generate                  # new migration from packages/core/src/db/schema.ts
pnpm --filter @halalicious/api migrate
docker compose up -d postgres     # local database
```

## Which skill to use (mandatory)

| Task | Skill |
|---|---|
| Any new feature or user-facing change | `feature-development` (it calls the others) |
| Schema or migration change | `database-migration` |
| New or changed `/api/v1` route | `api-endpoint` |
| New or changed page or component | `ui-page` |
| Anything touching orders, stock, cancel, pickup slots | `order-domain-rules` |
| Emails, Telegram, reminders, worker jobs | `notifications-outbox` |
| Writing or fixing tests | `testing` |
| Reviewing a PR or your own diff before opening one | `code-review` |
| Testing a merged change on the deployed test site (QA / tester agent) | `qa-testing` |
| Release, deploy, rollback | `release-deploy` |
| Production problem | `incident-triage` |
| Reviewing and polishing frontend work in `apps/web` (after `ui-page`) | `impeccable` (third-party, see below) |

`impeccable` is a third-party skill ([pbakaus/impeccable](https://github.com/pbakaus/impeccable), Apache 2.0),
copied at v4.12.0 / commit `89dd7ea` after a security review. It is installed **without its hooks** and with
telemetry off (`.impeccable/config.json`). It is an on-demand **reviewer and polisher**, not a designer:

1. Build the page or component with `ui-page`, following the feature spec.
2. Then run `/impeccable audit` (accessibility, contrast, responsive at 390 px, both colour schemes) and
   `/impeccable polish` on what changed; fix the findings or say in the PR why not.

Do not use its design-generation commands (`shape`, `new-work`, `bolder`, `overdrive`, ...). `ui-page`, the
feature spec and the brand tokens in `apps/web/src/app/globals.css` win over its suggestions: it refines, it does
not redesign the brand or invent a new visual direction. Update it only by re-auditing a newer
commit, never with `npx impeccable install|update`, and never add its hooks.

## Definition of done

- `pnpm typecheck`, `pnpm test` and `pnpm build` pass locally.
- New logic has tests in the same package; bug fixes have a test that failed before the fix.
- Contracts, `.env.example`, README or ADRs updated when behavior or config changed.
- PR description uses `.agents/templates/pr-description.md`.
- Diff is focused: no unrelated refactors, no formatting churn.

## Boundaries for agents

- Work on a branch (`feature/*`, `fix/*`) and open a pull request. Never push to `main`.
- **Roles per change:** the **author** (Claude Code or Codex) builds it with automated tests and a test-case file;
  the **code reviewer** (the other of the two) reviews the PR before merge; the **QA / tester agent** tests it on
  the deployed test site after merge (`qa-testing`) and files issues; the project lead signs off UAT. QA agents
  do not review PRs before merge and never change code, settings or data.
- **One agent, one git worktree, one branch.** Never work in the main checkout or switch branches in a
  folder another agent uses. Start every task with `git worktree add ../halalicious-<task> -b <branch> origin/main`.
  See [docs/agents-worktrees.md](docs/agents-worktrees.md).
- Never run deploys, change Render settings, or touch production data or secrets.
- Never add a dependency without saying why in the PR; prefer what is already installed.
- If a requirement is unclear or needs an owner decision, stop and write the question in the PR or issue
  instead of guessing.
- Keep customer data out of fixtures: use invented names, `@example.com` emails, `555-01xx` phone numbers.

## Not shipped to customers

`AGENTS.md`, `CLAUDE.md`, `.agents/`, `.claude/` and `docs/` are excluded from Docker images by
`.dockerignore`. They exist only for development.
