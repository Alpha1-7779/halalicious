// Seed command shipped in the api image, so a deployed container can load the catalog and
// locations without pnpm or the core sources:
//   all-in-one image:  node /app/api/dist/seed.js [--force]
//   api image:         node dist/seed.js [--force]
// Needs DATABASE_URL and a migrated database. Refuses when SITE_ENV=production unless --force.

import path from "node:path";
import { closeDb, getDb, logger } from "@halalicious/core";
import { loadSeedData, runSeedCli, seedDatabase } from "@halalicious/core/seed";

// Bundled next to this file by the build (scripts/copy-seed-data.mjs).
export const SEED_DATA_DIR = path.join(import.meta.dirname, "seed");

process.exitCode = await runSeedCli({
  argv: process.argv.slice(2),
  env: process.env,
  log: logger.child({ task: "seed" }),
  load: () => loadSeedData(SEED_DATA_DIR),
  connect: getDb,
  seed: seedDatabase,
  close: closeDb,
});
