# Halalicious

Online ordering for Halalicious Meats ("Meat on Wheels"): truck schedule, catalog, pickup orders,
owner confirmation by email and Telegram.

Step 2 adds the customer storefront for browsing the catalog, specials and pickup locations. Online ordering arrives in Step 3.

**New here? Start with [docs/GETTING_STARTED.md](docs/GETTING_STARTED.md).**

## AI agents

`AGENTS.md` holds the repo rules for every agent; `CLAUDE.md` imports it for Claude Code.
Workflows live in `.agents/skills/` (read by Codex; copied to `.claude/skills` for Claude Code on `pnpm install`),
templates in `.agents/templates/`, decisions in `docs/adr/`. None of these are copied into
Docker images. `pnpm check:agents` validates the harness and runs in CI.

## Layout

```
apps/web          Next.js storefront + owner admin           (port 3000, public)
apps/api          Hono REST /api/v1 + migrations             (port 4000, private)
apps/worker       Outbox sender, reminders, order expiry     (WORKER_MODE=loop|once)
packages/core     Business logic + database (Drizzle, Postgres, pino)
packages/contracts Shared Zod schemas and helpers
scripts/          start-all.mjs (all-in-one supervisor), copy-migrations.mjs
docs/             RENDER_SETUP.md
```

The web app reads through its server-side API client. The API and worker use `@halalicious/core` for database access.

## Local development

Requirements: Node 24 (`.nvmrc`), pnpm 10 (`corepack enable`), Docker for Postgres.
On a Mac, `brew bundle` installs them from the `Brewfile` (see [docs/GETTING_STARTED.md](docs/GETTING_STARTED.md#new-mac)).

```bash
cp .env.example .env          # then edit DATABASE_URL to the line below
# DATABASE_URL=postgres://halalicious:halalicious@localhost:5432/halalicious

docker compose up -d postgres
pnpm install
pnpm build                    # builds api so migrations are in apps/api/dist
pnpm --filter @halalicious/api migrate
pnpm dev                      # web :3000, api :4000, worker loop
```

Open http://localhost:3000. To populate the local storefront after migrating, run `pnpm --filter @halalicious/core seed`.

| Command | What it does |
|---|---|
| `pnpm typecheck` | TypeScript across every package |
| `pnpm test` | Vitest across every package |
| `pnpm build` | Next.js standalone build, api and worker bundles |
| `pnpm db:generate` | New SQL migration from `packages/core/src/db/schema.ts` |

## Docker

One Dockerfile, four targets: `web`, `api`, `worker`, `all`.

```bash
docker compose --profile all up --build      # one container
docker compose --profile split up --build    # three containers
docker build --target api -t halalicious-api .
docker buildx bake -f docker-bake.hcl        # web, api, worker images
```

## Deploy

Push to `main` → GitHub Actions runs typecheck, tests and build → builds the `all` image →
pushes `ghcr.io/<owner>/halalicious-all:sha-<commit>` → triggers Render to deploy that tag.

First-time setup: [docs/RENDER_SETUP.md](docs/RENDER_SETUP.md).

## Endpoints today

| Path | Service | Notes |
|---|---|---|
| `GET /` | web | Storefront, next pickup times, specials and categories |
| `GET /locations` | web | Pickup locations, weekly hours and upcoming closures |
| `GET /shop?location=mesa` | web | Catalog for the selected pickup location |
| `GET /health` | web, api | Liveness (Render health check) |
| `GET /ready` | api | Database reachable |
| `GET /api/v1/meta` | api | Needs `x-service-token` |
