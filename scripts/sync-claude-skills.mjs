// Copies .agents/skills (the single source) into .claude/skills so Claude Code finds them.
// Runs on `pnpm install` (postinstall) and `pnpm sync:skills`. Works on Windows, macOS and Linux
// without symlinks. .claude/skills is generated and git-ignored: edit skills in .agents/skills only.

import { cpSync, existsSync, lstatSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const source = path.join(root, ".agents", "skills");
const target = path.join(root, ".claude", "skills");

// Docker builds exclude .agents; nothing to do there.
if (!existsSync(source)) {
  console.log("sync-claude-skills: no .agents/skills, skipping");
  process.exit(0);
}

// Replace whatever is there: an old symlink, a text file left by Windows Git, or a stale copy.
if (existsSync(target) || isLink(target)) rmSync(target, { recursive: true, force: true });
mkdirSync(path.dirname(target), { recursive: true });
cpSync(source, target, { recursive: true });
console.log("sync-claude-skills: copied .agents/skills -> .claude/skills");

function isLink(p) {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}
