// Validates the agent harness: every skill has SKILL.md with name + description,
// the folder name matches `name`, every skill is listed in AGENTS.md, and agent files
// are excluded from Docker images. Run: node scripts/check-agents.mjs

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const skillsDir = path.join(root, ".agents/skills");
const errors = [];

const agentsMd = readFileSync(path.join(root, "AGENTS.md"), "utf8");

for (const name of readdirSync(skillsDir)) {
  const dir = path.join(skillsDir, name);
  const file = path.join(dir, "SKILL.md");
  if (!existsSync(file)) {
    errors.push(`${name}: missing SKILL.md`);
    continue;
  }
  const text = readFileSync(file, "utf8");
  const fm = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!fm) {
    errors.push(`${name}: missing YAML frontmatter`);
    continue;
  }
  const field = (key) => fm[1].match(new RegExp(`^${key}:\\s*(.+)$`, "m"))?.[1]?.trim();
  const skillName = field("name");
  const description = field("description");
  if (skillName !== name) errors.push(`${name}: frontmatter name "${skillName}" must equal folder name`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) errors.push(`${name}: use lowercase-kebab-case`);
  if (!description || description.length < 40) errors.push(`${name}: description missing or too short`);
  if (description && description.length > 1024) errors.push(`${name}: description over 1024 characters`);
  if (!agentsMd.includes(`\`${name}\``)) errors.push(`${name}: not listed in AGENTS.md skill table`);
}

const dockerignore = readFileSync(path.join(root, ".dockerignore"), "utf8").split("\n").map((l) => l.trim());
for (const entry of ["AGENTS.md", "CLAUDE.md", ".agents", ".claude", "docs"]) {
  if (!dockerignore.includes(entry)) errors.push(`.dockerignore must exclude ${entry}`);
}

// Golden rule 1: apps never touch the database. Only packages/core may import these.
const dbPackages = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)["'](drizzle-orm|drizzle-kit|pg|pg-pool|postgres)(?:\/[^"']*)?["']/g;
const appsDir = path.join(root, "apps");
for (const app of readdirSync(appsDir)) {
  const srcDir = path.join(appsDir, app, "src");
  if (!existsSync(srcDir)) continue;
  for (const rel of readdirSync(srcDir, { recursive: true })) {
    if (!/\.(?:[cm]?[jt]sx?)$/.test(rel)) continue;
    const text = readFileSync(path.join(srcDir, rel), "utf8");
    for (const match of text.matchAll(dbPackages)) {
      const file = path.posix.join("apps", app, "src", rel.split(path.sep).join("/"));
      errors.push(`${file}: imports "${match[1]}"; only packages/core may touch the database (golden rule 1)`);
    }
  }
}

// Toolchain: the pnpm version in the Dockerfile must match package.json "packageManager",
// otherwise Docker builds use a different pnpm than CI and local development.
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const pinned = /^pnpm@([^+]+)/.exec(pkg.packageManager ?? "")?.[1];
const dockerPnpm = /^ARG PNPM_VERSION=(\S+)$/m.exec(readFileSync(path.join(root, "Dockerfile"), "utf8"))?.[1];
if (!pinned) errors.push('package.json must set "packageManager": "pnpm@<version>"');
else if (dockerPnpm !== pinned) {
  errors.push(`Dockerfile ARG PNPM_VERSION (${dockerPnpm ?? "missing"}) must equal package.json packageManager (pnpm@${pinned})`);
}

if (errors.length) {
  console.error(`Agent harness check failed:\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log(`Agent harness OK: ${readdirSync(skillsDir).length} skills`);
