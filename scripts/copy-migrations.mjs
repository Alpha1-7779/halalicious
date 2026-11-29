// Copies packages/core/drizzle into the given folder so the api image can run migrations.
// Usage (from apps/api): node ../../scripts/copy-migrations.mjs dist/drizzle

import { cpSync, existsSync, rmSync } from "node:fs";
import path from "node:path";

const target = process.argv[2];
if (!target) {
  console.error("usage: copy-migrations.mjs <target-dir>");
  process.exit(1);
}

const source = path.resolve(import.meta.dirname, "../packages/core/drizzle");
if (!existsSync(source)) {
  console.error(`no migrations at ${source}; run "pnpm db:generate" first`);
  process.exit(1);
}

rmSync(target, { recursive: true, force: true });
cpSync(source, target, { recursive: true });
console.log(`copied migrations to ${target}`);
