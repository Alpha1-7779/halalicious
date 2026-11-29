---
name: release-deploy
description: Use when preparing a release, checking a deploy, changing the CI/CD workflow or Dockerfile, or rolling back the Halalicious app on Render. Agents prepare and verify; a human merges and approves. Not for writing features.
---

# Release and deploy

## How a release happens

1. PR merged to `main` (human approval required).
2. GitHub Actions `ci-deploy.yml`: typecheck → test → build → build `all` image →
   push `ghcr.io/<owner>/halalicious-all:sha-<commit>` and `:latest` → Render deploy hook with that tag.
3. Render pulls the image. On start, `RUN_MIGRATIONS=true` applies pending migrations, then web,
   api and worker start. Health check: `GET /health`.

Agents do **not** trigger deploys, edit Render settings or read production secrets.

## Before merging (agent checklist for the PR)

- [ ] CI green on the PR
- [ ] Migrations are additive or follow the safe-change table in `database-migration`
- [ ] New environment variables listed in the PR and in `.env.example`, with who sets them on Render
- [ ] For risky changes, a filled `.agents/templates/change-request.md`
- [ ] Release notes: one line per user-visible change

## After deploy (verify)

1. Site home page footer shows **System OK** and the new `sha-` version.
2. `GET /health` 200 on the public URL.
3. Render logs: `migrations complete`, `api listening`, `scheduled jobs pass complete`, no errors.
4. Smoke test the changed flow on a phone.

## Rollback

- Render → service → Events → previous deploy → **Rollback**, or redeploy an older `sha-` tag.
- Migrations do not roll back automatically. That is why schema changes must be backward
  compatible with the previous release.
- Record what happened with `.agents/templates/rca.md` if customers were affected.

## Changing CI or Docker

- Keep the four Dockerfile targets working: `web`, `api`, `worker`, `all`.
- Verify locally: `pnpm build`, `docker build --target all .`, and
  `docker compose --profile all up` if Docker is available.
- Agent files (`AGENTS.md`, `CLAUDE.md`, `.agents/`, `.claude/`, `docs/`) must stay in `.dockerignore`.
