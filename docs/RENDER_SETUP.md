# Render setup (Step 1)

Goal: every push to `main` runs the checks, builds the all-in-one image, pushes it to
GitHub Container Registry (GHCR), and deploys that exact image on Render.

Cost: Starter web service (always on) + Postgres Basic-256mb + storage, about $15/month.

## 1. GitHub

1. Create a **private** repo and push this code to `main`.
2. The first push runs the workflow. The `check` job should pass; the `deploy` job pushes
   `ghcr.io/<you>/halalicious-all:latest` and skips the Render step (no hook yet).
3. Create a **classic personal access token** with only `read:packages`. Render uses it to pull the image.

## 2. Render: database

1. **New → Postgres**. Name `halalicious-db`, region **Oregon** (closest to Arizona),
   plan **Basic-256mb**, Postgres 17.
2. Copy the **Internal Database URL** once it is ready.

## 3. Render: web service

1. **Workspace Settings → Registry Credentials → Add**: name `ghcr`, registry GitHub,
   your GitHub username, the token from step 1.3.
2. **New → Web Service → Existing Image**:
   `ghcr.io/<you>/halalicious-all:latest`, credential `ghcr`.
3. Name `halalicious`, region **Oregon**, plan **Starter**.
4. **Health Check Path**: `/health`.
5. **Environment variables**:

| Key | Value |
|---|---|
| `DATABASE_URL` | Internal Database URL from step 2 |
| `RUN_MIGRATIONS` | `true` |
| `API_SERVICE_TOKEN` | long random string (`openssl rand -hex 32`) |
| `SESSION_SECRET` | another long random string |
| `ORDER_LINK_SECRET` | another long random string (at least 32 characters); signs customer order-status links, so changing it breaks links already emailed |
| `PUBLIC_BASE_URL` | `https://<your-domain>` |
| `TZ` | `America/Phoenix` |
| `SITE_ENV` | **Required.** `test` for hal.tst.wedigitiz.com; `production` only on the owner's real domain. Blank or missing = the whole site is `noindex`, so Google never lists it |
| `BUSINESS_PHONE`, `BUSINESS_WHATSAPP` | Storefront contact numbers in E.164. Use a test WhatsApp number on the test site and the owner's business number in production. The footer and B7 Reserve panel use `resolveStorefrontContact` for WhatsApp. The resolver uses the public shop number when the phone setting is blank or invalid, and the resolved phone when the WhatsApp setting is blank or invalid. The `/site` contact fields report blank or invalid settings as `null`. |
| `RESEND_API_KEY` | A Resend API key with **Sending access** only, limited to the domain `mail.wedigitiz.com`, named `halalicious-app` (create it at https://resend.com/api-keys). Never use a full-access key here. Used from Step 3 |
| `EMAIL_FROM` | `order_noreply@mail.wedigitiz.com` (the verified Resend sending domain) |
| `OWNER_EMAILS`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TURNSTILE_*` | fill in as each account is ready (used from Step 3) |

Do not set `PORT`; Render provides it and the web server reads it.

6. Create the service. The first deploy pulls `latest`, runs migrations, and starts.
   Open `https://<service>.onrender.com/` — the footer should say **System OK**.

Alternative: apply `render.yaml` as a Blueprint to create both at once.

## 4. Connect CI to Render

1. Render service → **Settings → Deploy Hook** → copy the URL.
2. GitHub repo → **Settings → Environments → New environment** `production`.
3. Add environment secret `RENDER_DEPLOY_HOOK_URL` with that URL.
4. Push a small change to `main`. The workflow now deploys `:sha-<commit>` to Render.
   The footer shows the new version.

Render only accepts a hook `imgURL` that matches the service's image apart from the tag,
so keep the service set to `ghcr.io/<you>/halalicious-all`.

## 5. Domain

1. Render service → **Settings → Custom Domains** → add `www.<domain>` and `<domain>`.
2. In Cloudflare DNS, create the CNAME records Render shows.
   Start with the proxy **off** (grey cloud) until Render issues the certificate,
   then turn it on and set SSL mode to **Full (strict)**.

## Rollback

Render → service → **Events** → pick an earlier deploy → **Rollback**. Every deploy is a
separate `sha-` tag in GHCR, so any previous version can be redeployed.

## Later: split into three services

Build `web`, `api` and `worker` images with `docker buildx bake -f docker-bake.hcl --push`.
Then create a public Web Service (web), a Private Service (api) and a Cron Job (worker,
`WORKER_MODE=once`). Set `API_INTERNAL_URL` on web to the api's private address.
