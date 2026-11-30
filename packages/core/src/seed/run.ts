// Entry point for `pnpm --filter @halalicious/core seed [--force]`.
// Needs DATABASE_URL and an already-migrated database (`pnpm --filter @halalicious/api migrate`).

import { closeDb, getDb } from "../db/client";
import { logger } from "../logger";
import { runSeedCli } from "./cli";
import { loadSeedData } from "./data";
import { seedDatabase } from "./seed";

process.exitCode = await runSeedCli({
  argv: process.argv.slice(2),
  env: process.env,
  log: logger.child({ task: "seed" }),
  load: () => loadSeedData(),
  connect: getDb,
  seed: seedDatabase,
  close: closeDb,
});
