// Copies the seed JSON files (packages/core/seed/*.json) into the given folder so the api image
// can run dist/seed.js without the core sources.
// Usage (from apps/api): node ../../scripts/copy-seed-data.mjs dist/seed

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";

const target = process.argv[2];
if (!target) {
  console.error("usage: copy-seed-data.mjs <target-dir>");
  process.exit(1);
}

const source = path.resolve(import.meta.dirname, "../packages/core/seed");
const files = existsSync(source) ? readdirSync(source).filter((f) => f.endsWith(".json")) : [];
if (!files.includes("catalog.json") || !files.includes("locations.json")) {
  console.error(`seed data missing in ${source} (need catalog.json and locations.json)`);
  process.exit(1);
}

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
for (const file of files) cpSync(path.join(source, file), path.join(target, file));
console.log(`copied ${files.length} seed files to ${target}`);
