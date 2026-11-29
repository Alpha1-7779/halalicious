# CLAUDE.md

@AGENTS.md

## Claude Code notes

- Project skills are copied into `.claude/skills/` from `.agents/skills/` (shared with Codex) by
  `pnpm install` or `pnpm sync:skills`. Edit skills only in `.agents/skills/`.
- Run `pnpm typecheck && pnpm test` before saying a task is done.
- Use plan mode for anything that touches more than one package.
