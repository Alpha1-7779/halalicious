# syntax=docker/dockerfile:1.7
#
# Halalicious — one Dockerfile, four images.
#
#   docker build --target web    -t halalicious-web .
#   docker build --target api    -t halalicious-api .
#   docker build --target worker -t halalicious-worker .
#   docker build --target all    -t halalicious-all .     # web + api + worker in one container
#
# Expects a pnpm monorepo:
#   apps/web      Next.js (next.config: output: "standalone")
#   apps/api      Node API  -> dist/server.js, dist/migrate.js
#   apps/worker   Outbox / reminders -> dist/worker.js
#   packages/*    core (business logic), contracts (Zod / OpenAPI)

ARG NODE_VERSION=24-alpine
# Must match "packageManager" in package.json (checked by scripts/check-agents.mjs in CI).
ARG PNPM_VERSION=10.34.9

# ---------- base: Node + pinned pnpm ----------
FROM node:${NODE_VERSION} AS base
ARG PNPM_VERSION
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    NEXT_TELEMETRY_DISABLED=1 \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
# Pin pnpm explicitly: without it Corepack downloads the latest pnpm, whose rules differ.
RUN corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate
WORKDIR /repo

# ---------- fetch: download deps from the lockfile only (cached layer) ----------
FROM base AS fetch
# package.json carries "packageManager", so Corepack uses the pinned pnpm here too.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm fetch

# ---------- build: install, build every app, prune prod deps for api/worker ----------
FROM fetch AS build
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --offline
RUN pnpm -r build
# --legacy keeps `pnpm deploy` working without inject-workspace-packages (pnpm 10+)
# --no-optional: drizzle-orm lists @types/pg as an optional peer, which our devDependency satisfies,
# so without it the type packages (and @types/node) land in the production images.
RUN pnpm --filter=@halalicious/api    deploy --prod --no-optional --legacy /out/api \
 && pnpm --filter=@halalicious/worker deploy --prod --no-optional --legacy /out/worker
# tsup bundles the workspace packages into dist/, so drop the TypeScript sources and tests that
# `pnpm deploy` copies into node_modules. The images carry build output and npm deps only.
RUN rm -rf /out/*/node_modules/@halalicious /out/*/node_modules/.pnpm/@halalicious* /out/*/node_modules/.pnpm/node_modules/@halalicious

# ---------- runtime: shared slim base for every image ----------
FROM node:${NODE_VERSION} AS runtime
ARG APP_VERSION=dev
RUN apk add --no-cache tini wget \
 && addgroup -S app && adduser -S app -G app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    APP_VERSION=${APP_VERSION}
WORKDIR /app
ENTRYPOINT ["/sbin/tini", "--"]

# ---------- web: Next.js storefront + owner admin (public) ----------
FROM runtime AS web
COPY --from=build --chown=app:app /repo/apps/web/.next/standalone ./
COPY --from=build --chown=app:app /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=app:app /repo/apps/web/public ./apps/web/public
USER app
ENV PORT=3000 HOSTNAME=0.0.0.0
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null || exit 1
CMD ["node", "apps/web/server.js"]

# ---------- api: REST /api/v1 + business logic (private) ----------
FROM runtime AS api
COPY --from=build --chown=app:app /out/api ./
USER app
ENV PORT=4000 HOST=0.0.0.0
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null || exit 1
# Run migrations with: docker run ... halalicious-api node dist/migrate.js
# Load seed data with: docker run ... halalicious-api node dist/seed.js   (all-in-one: /app/api/dist/seed.js)
CMD ["node", "--enable-source-maps", "dist/server.js"]

# ---------- worker: outbox sender, reminders, order expiry ----------
# WORKER_MODE=loop  -> runs forever (every WORKER_INTERVAL_SECONDS)
# WORKER_MODE=once  -> one pass then exit (for Render cron / Cloud Run Jobs)
FROM runtime AS worker
COPY --from=build --chown=app:app /out/worker ./
USER app
ENV WORKER_MODE=loop WORKER_INTERVAL_SECONDS=60
CMD ["node", "--enable-source-maps", "dist/worker.js"]

# ---------- all: web + api + worker in one container ----------
FROM runtime AS all
COPY --from=build --chown=app:app /repo/apps/web/.next/standalone ./web/
COPY --from=build --chown=app:app /repo/apps/web/.next/static ./web/apps/web/.next/static
COPY --from=build --chown=app:app /repo/apps/web/public ./web/apps/web/public
COPY --from=build --chown=app:app /out/api ./api/
COPY --from=build --chown=app:app /out/worker ./worker/
COPY --chown=app:app scripts/start-all.mjs ./start-all.mjs
USER app
# API listens on localhost only; web is the single public port.
ENV PORT=3000 \
    API_PORT=4000 \
    API_INTERNAL_URL=http://127.0.0.1:4000 \
    WORKER_MODE=loop \
    WORKER_INTERVAL_SECONDS=60 \
    RUN_MIGRATIONS=true
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null \
   && wget -qO- "http://127.0.0.1:${API_PORT}/health" >/dev/null || exit 1
CMD ["node", "/app/start-all.mjs"]
