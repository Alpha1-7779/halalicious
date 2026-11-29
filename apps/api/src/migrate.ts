// Applies pending SQL migrations from dist/drizzle (copied from packages/core/drizzle at build).
// Run before each release: `node dist/migrate.js`.

import path from "node:path";
import { closeDb, logger, runMigrations } from "@halalicious/core";

const folder = path.join(import.meta.dirname, "drizzle");

try {
  logger.info({ folder }, "running migrations");
  await runMigrations(folder);
  logger.info("migrations complete");
  await closeDb();
} catch (err) {
  logger.error({ err }, "migrations failed");
  await closeDb();
  process.exit(1);
}
