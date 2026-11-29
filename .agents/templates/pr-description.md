## What
One or two sentences: what changes for the customer or the owner.

## Why
Link to the spec, issue, design doc section or ADR.

## How
Main changes per package:
- `packages/contracts`:
- `packages/core`:
- `apps/api`:
- `apps/web`:
- Migrations:

## Owner decisions / settings
Settings added or used, and their defaults. Questions that still need the owner.

## Tests
- Added:
- Ran: `pnpm typecheck` ✅ `pnpm test` ✅ `pnpm build` ✅

## Deploy notes
- New environment variables (and who sets them on Render):
- Migration: additive / needs two-step / none
- Rollback safe: yes / no (why)

## Screenshots
Phone width (375 px) for UI changes.

## Checklist
- [ ] Follows `AGENTS.md` golden rules
- [ ] Self-reviewed with the `code-review` skill
- [ ] Docs / `.env.example` / ADR updated if needed
