# Agent harness

Instructions and templates for AI coding agents working on this repo. Development only:
excluded from Docker images and never shipped to customers.

```
AGENTS.md                 Repo rules every agent reads first (Codex, Cursor, Copilot)
CLAUDE.md                 Imports AGENTS.md for Claude Code
.agents/
├── README.md             This file
├── skills/               One folder per workflow; each has SKILL.md
│   ├── feature-development/   End-to-end feature slice (start here)
│   ├── database-migration/    Schema change and Drizzle migration
│   ├── api-endpoint/          New /api/v1 route with contract and tests
│   ├── ui-page/               Next.js page or component, brand, mobile-first
│   ├── order-domain-rules/    Orders, stock, cancel, slots: the business rules
│   ├── notifications-outbox/  Email, Telegram, worker jobs via the outbox
│   ├── testing/               What and how to test
│   ├── code-review/           Review checklist before a PR
│   ├── release-deploy/        CI, Render deploy, rollback
│   └── incident-triage/       Production problem runbook
└── templates/
    ├── feature-spec.md
    ├── adr.md
    ├── pr-description.md
    ├── test-plan.md
    ├── change-request.md
    ├── runbook.md
    └── rca.md
.claude/skills  ->  ../.agents/skills   (symlink so Claude Code finds the same skills)
```

## How agents find skills

- **Codex** reads repo skills from `.agents/skills/`.
- **Claude Code** reads project skills from `.claude/skills/` (the symlink).
- Each `SKILL.md` starts with `name` and `description`. Agents see only those two fields until a task
  matches, then load the full file, so keep descriptions specific about when to use the skill.

## Adding or changing a skill

1. Create `.agents/skills/<name>/SKILL.md`; the folder name must equal the `name` field.
2. Write the description as "Use when … Not for …".
3. Keep it under about 200 lines. Put long reference material in `references/` inside the skill folder.
4. Add it to the skill table in `AGENTS.md`.
5. `node scripts/check-agents.mjs` (also runs in CI) validates every skill.

## Windows note

Git on Windows may check out the `.claude/skills` symlink as a text file. Enable symlinks
(`git config core.symlinks true` with Developer Mode on) or copy `.agents/skills` to `.claude/skills`.
