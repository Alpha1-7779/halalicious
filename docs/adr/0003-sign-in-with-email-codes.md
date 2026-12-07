# ADR-0003: Customers and staff sign in with email codes through Better Auth, in the api

**Status:** Proposed · **Date:** 2026-12-07 · **Deciders:** project lead

## Context
Step 3 adds optional customer accounts; Step 4 adds owner, manager and staff logins with roles. The design doc
picked a 6-digit email code for customers because most arrive from WhatsApp, whose in-app browser breaks magic
links, and a magic link for the owner; its later "Staff roles" section moved staff to email codes too. The app
is split (ADR-0001): a public Next.js web app and a private Hono api that owns all business logic and database
access. Sessions must work on the public site's domain, customer and staff sessions must never mix, and we have
two weeks.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| **Better Auth (email-OTP plugin, Drizzle adapter), mounted in the api** | Codes, sessions, rate limits and verification tables built in; Drizzle schema generated into our migrations; runs on Hono; TypeScript | A new dependency; two instances needed to keep customer and staff sessions apart |
| Auth.js (NextAuth) in the web app | Popular with Next.js | Lives in web, so web would touch the database (golden rule 1); email codes are not first-class |
| Hand-written codes and sessions in core | No dependency | Security-sensitive code to write and test in two weeks; easy to get token storage, expiry or rate limits wrong |
| Hosted (Clerk, Auth0) | Fastest UI | Monthly cost per user, customer data with a third party, harder to move hosts |

## Decision
Use **Better Auth with its email-OTP plugin and Drizzle adapter, mounted in `apps/api` under `/api/v1/auth`**,
as **two instances**: one for customers (`user`, `session`, `verification` tables; 60-day sessions) and one for
staff (`staff`, `staff_session`, `staff_verification`; 30-day sessions; sign-in allowed only for active staff
emails, the first owner seeded from `OWNER_EMAILS`). Codes are 6 digits, valid 10 minutes, sent through the
outbox like every other email. The web app forwards `/api/auth/*` and `/api/admin-auth/*` to the api and passes
the session cookie through, so cookies are set on the site's own domain (HTTP-only, Secure, SameSite=Lax) and the
api stays private. Roles and location scopes are checked in core services.

## Consequences
- New dependency `better-auth`; its tables are generated into our Drizzle schema and migrated like the rest.
- A customer session can never authorize an admin route: different cookie names, tables and instance.
- Sign-in emails depend on the outbox worker; the worker must run with the api (it does in the all-in-one image).
- Rate limits: 3 codes per email per 10 minutes, 10 per IP per hour, plus Turnstile on the sign-in form.
- Action-token links (confirm/decline) stay separate from sessions (hashed, 48 h, single use, POST only).

## Revisit when
Customers ask for SMS or WhatsApp codes or Google sign-in, or Better Auth's email-OTP plugin stops meeting the
rate-limit or cookie requirements above.
