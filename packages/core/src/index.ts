// Business logic lives here. Apps (web, api, worker) call these functions;
// only this package talks to Postgres, Resend and Telegram.

export * as schema from "./db/schema";
export { closeDb, getDb, hasDatabase, pingDb, runMigrations, type Db, type DbOrTx } from "./db/client";
export { DomainError, LocationNotFoundError } from "./services/errors";
export {
  getLocation,
  getLocationSlots,
  getPickupDays,
  listLocations,
  type ServiceOptions,
} from "./services/locations";
export { getSiteInfo, type SiteEnv } from "./services/site";
export { effectivePrice, getCatalog, getSpecials, isSpecialActive } from "./services/catalog";
export { logger, safeError, type Logger, type SafeError } from "./logger";
export { runScheduledJobs, type JobResult } from "./jobs/index";
