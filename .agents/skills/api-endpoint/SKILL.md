---
name: api-endpoint
description: Use when adding or changing a route under /api/v1 in apps/api (public, customer /me, owner /admin or /internal cron routes), including auth, validation and error mapping. Not for Next.js pages or server actions (use ui-page).
---

# API endpoint (Hono, `apps/api`)

Routes are thin. All rules live in `packages/core` services. Every shape is a Zod contract.

## Steps

1. **Contract** in `packages/contracts`: request body or query schema and response schema.
2. **Service function** in core (see `feature-development`). The route must not contain business rules.
3. **Route** in `apps/api/src/routes/<area>.ts`, mounted from `app.ts`:
   - Parse input with the contract (`schema.safeParse`). On failure return 400 with
     `{ error: { code: "VALIDATION", message, details } }`.
   - Resolve the actor (service token, customer session, owner session) before calling the service.
   - Call the service, return the response typed with the contract (`c.json<Response>(…)`).
4. **Tests** in `apps/api/src/routes/<area>.test.ts` using `app.request()`.

## Access levels

| Prefix | Who | Check |
|---|---|---|
| `/health`, `/ready` | Anyone | None |
| `/api/v1/*` | Web app server | `x-service-token` (constant-time compare) |
| `/api/v1/me/*` | Signed-in customer | Customer session; every query filtered by that user |
| `/api/v1/admin/*` | Owner or staff | Owner session and role; action tokens only for confirm/decline |
| `/api/v1/internal/*` | Cron / worker | Cron secret header |

## Error mapping

| Domain error | HTTP |
|---|---|
| `VALIDATION` | 400 |
| `UNAUTHORIZED` | 401 |
| `FORBIDDEN` | 403 |
| `NOT_FOUND` | 404 (also when the record exists but belongs to someone else) |
| `SLOT_CLOSED`, `OUT_OF_STOCK`, `INVALID_TRANSITION`, `TOKEN_EXPIRED` | 409 |
| `RATE_LIMITED` | 429 |
| anything else | 500, logged with request id, generic message to client |

## Rules

- Response bodies never include secrets, password-like tokens or another customer's data.
- Lists are paged (`?cursor=` or `?page=`, max 50).
- Mutations that the browser could repeat (create order) accept an idempotency key.
- Log with the core `logger`, include `requestId`; never log full request bodies with personal data.

## Test checklist

- [ ] Happy path
- [ ] Missing or wrong token / session → 401
- [ ] Customer A cannot read customer B's resource → 404
- [ ] Invalid body → 400
- [ ] Each domain error maps to the right status
