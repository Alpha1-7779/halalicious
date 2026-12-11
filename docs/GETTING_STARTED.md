# Getting started (day 1)

About 1–2 hours end to end. Each step ends with a check.

## 1. Install tools on your machine

| Tool | Why | Check |
|---|---|---|
| Node 24 (via nvm or fnm) | Runtime | `node -v` → v24.x |
| pnpm 10 (`corepack enable`) | Package manager | `pnpm -v` → 10.x |
| Docker Desktop | Local Postgres, image builds | `docker compose version` |
| Git + GitHub CLI (`gh`) | Repo and PRs | `gh auth status` |
| Codex and/or Claude Code | AI agents | opens in the repo folder |

### New Mac

Install [Homebrew](https://brew.sh), then from the repo root:

```bash
brew bundle                          # tools in Brewfile: git, gh, fnm, Docker Desktop, VS Code
echo 'eval "$(fnm env --use-on-cd)"' >> ~/.zshrc && source ~/.zshrc
fnm install                          # Node version from .nvmrc
corepack enable                      # pnpm version from package.json "packageManager"
gh auth login
git config --global user.name "<your name>"
git config --global user.email "<your GitHub email>"
```

Start Docker Desktop once, then run section 4 (skip `gh repo create`; use `gh repo clone` instead).
Not in git, so set up again by hand on a new machine:

- `.env`: copy `.env.example` and fill it in. Move secret values through a password manager, never chat or email.
- Claude Code: install it (VS Code extension or CLI) and sign in. Its memory folder lives in `~/.claude/projects/`.
- Codex and any QA agent config (MCP servers, skills) live in your home folder; redo them and update Windows paths.
- Worktrees (`../halalicious-<task>`) are local; create new ones per task.

## 2. Create the repository

```bash
unzip halalicious-step1.zip && cd halalicious
git init -b main
git add -A
git commit -m "Step 1: walking skeleton and agent harness"
gh repo create halalicious --private --source . --push
```

Check: the repo is on GitHub and the **CI and deploy** workflow runs. The `check` job should pass;
`deploy` pushes the image and skips Render until the hook secret exists.

## 3. Protect `main`

GitHub → Settings → Branches → Add rule for `main`:
- Require a pull request before merging (1 approval).
- Require status check **Typecheck, test, build** to pass.
- Block force pushes.

Check: pushing directly to `main` is refused. All work, human or agent, goes through PRs.

## 4. Run it locally

```bash
cp .env.example .env
# set: DATABASE_URL=postgres://halalicious:halalicious@localhost:5432/halalicious
docker compose up -d postgres
pnpm install
pnpm build
pnpm --filter @halalicious/api migrate
pnpm dev
```

Check: http://localhost:3000 shows the holding page with **System OK · api dev**.

## 5. Deploy to Render

Follow [RENDER_SETUP.md](RENDER_SETUP.md). Check: a push to `main` updates the live site and the
footer shows the new `sha-` version.

## 6. Plan the work

Create GitHub Issues (or a GitHub Project board) for the next steps, one issue per slice:

- Step 2: schema and seed for catalog and schedule; Home, Schedule, Shop, Product pages
- Step 3: cart, checkout, stock reservation, outbox, emails, Telegram, owner confirm page, customer sign-in and order history
- Step 4: owner admin (orders, stock plan, products, slots), banners, profile, Order again
- Step 5: test with the owner and 5–10 customers, launch

Write each issue with `.agents/templates/feature-spec.md`.

## 7. Work with AI agents

Open Codex or Claude Code in the repo root. Both read `AGENTS.md` (Claude through `CLAUDE.md`)
and find the skills in `.agents/skills/` (Claude through `.claude/skills`, which `pnpm install` generates).

Example first prompt:

> Use the feature-development skill to implement issue #2 (catalog and schedule).
> Work on branch feature/catalog-schedule, follow AGENTS.md, and open a PR using the
> pr-description template. List any questions for the owner instead of guessing.

Your loop for every slice:

1. Agent plans → you approve the plan.
2. Agent builds on a branch and opens a PR.
3. Review with the `code-review` skill (ask a second agent to review, then read it yourself).
4. CI green → you merge → Render deploys.
5. Check the live site on your phone.

Rules that keep this safe: agents never push to `main`, never deploy, and never see production
secrets or customer data. Those stay with you.
