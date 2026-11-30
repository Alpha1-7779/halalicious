# Step 2 — task split (Claude Code and Codex)

Spec: [step-2-catalog-locations.md](step-2-catalog-locations.md). Every task follows `AGENTS.md`,
starts with the `feature-development` skill, works on its own branch from `main`, and ends with a PR
using `.agents/templates/pr-description.md`. Each PR is reviewed by the other agent with the
`code-review` skill before you merge.

## Who does what

- **Claude Code** takes tasks that touch several packages or carry domain rules (schema, services, API).
- **Codex** takes tasks with clear boundaries inside one package (pure functions, UI foundation, pages against a fixed contract).
- Tasks in the same wave touch different folders, so they can run at the same time without merge conflicts.

## Wave 1 — start now, in parallel

### T1 · Schema, migration and seed — Claude Code
Branch `feature/step2-schema-seed` · Skills: `database-migration`, `testing`
- Add the 8 tables from the spec to `packages/core/src/db/schema.ts`; `pnpm db:generate`; review the SQL.
- `packages/core/src/seed/run.ts` + `seed` script: idempotent upserts from `packages/core/seed/*.json`; production guard.
- Tests: seed twice gives the same counts; production guard refuses.
- Touches only `packages/core/src/db`, `packages/core/src/seed`, `packages/core/package.json`.

### T2 · Pickup slot generator — Codex
Branch `feature/step2-slot-generator` · Skills: `order-domain-rules`, `testing`
- Pure function `generateSlots({ rules, closedDates, date, now, bookedCounts })` in
  `packages/core/src/services/slots.ts`. No database access. Arizona time (UTC-7, no DST).
- Returns `{ startsAt: ISO UTC, label: "10:30 AM", full: boolean }[]`.
- Tests: lead time, days ahead, closed dates, closed weekday, last slot = close − slot length,
  15/30/60-minute slots, `max_per_slot` with booked counts, the 14:10 → 16:30 example in the spec.
- Touches only `packages/core/src/services/slots.ts` and its test.

### T3 · Brand foundation — Codex
Branch `feature/step2-brand-ui` · Skills: `ui-page`
- Tailwind `@theme` tokens, Archivo + Source Sans 3 via `next/font/google`, base type scale.
- `Header`, `Footer`, `Button`, `Badge`, `PriceTag` (regular, special strike-through, "Ask for price"),
  `SunsetScene` (SVG), `EmptyState`, skeletons. Use invented placeholder data only.
- A `/styleguide` page shown only when `SITE_ENV` is not `production`.
- Touches only `apps/web/src/components`, `apps/web/src/app/globals.css`, `layout.tsx`, `/styleguide`.

## Wave 2 — after T1 and T2 merge

### T4 · Contracts, services and public API — Claude Code
Branch `feature/step2-catalog-api` · Skills: `api-endpoint`, `order-domain-rules`, `testing`
- Zod schemas in `packages/contracts` for locations, slots, catalog, specials.
- `packages/core/src/services/catalog.ts` and `locations.ts` (effective price and special rules,
  location visibility, slots through `generateSlots`).
- Hono routes from the spec table behind `x-service-token`; error mapping.
- Tests: special active/expired/future, Ask for price, hidden location 404, route auth and validation.

## Wave 3 — after T3 and T4 merge

### T5 · Customer pages — Codex
Branch `feature/step2-customer-pages` · Skills: `ui-page`
- `/`, `/locations`, `/shop?location=` from the spec, reading through `apps/web/src/lib/api.ts`.
- `hal_location` cookie; loading, empty, error and 404 states; Add button disabled ("Ordering opens soon").
- Check at 390 px wide and run an accessibility pass (contrast, tap targets, headings).

## Wave 4 — release

### T6 · Deploy to test and owner review — you (Gowtham), Claude Code helps
- Merge to `main`; CI builds and deploys to hal.tst.wedigitiz.com.
- Run the seed against the test database once (Render shell: `node /app/api/dist/seed.js`; the image has no pnpm or core sources).
- Send the owner the link with the open questions from the spec.

## Hand-off prompts

Claude Code (in the repo folder, run `claude`):
> Read AGENTS.md and docs/specs/step-2-catalog-locations.md. Do task T1 from docs/specs/step-2-tasks.md. Plan first, then build, then open a PR.

Codex:
> Read AGENTS.md and docs/specs/step-2-catalog-locations.md. Do task T2 from docs/specs/step-2-tasks.md on branch feature/step2-slot-generator. Touch only the files listed. Run pnpm typecheck && pnpm test, then open a PR.
