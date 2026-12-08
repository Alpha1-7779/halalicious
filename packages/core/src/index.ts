// Business logic lives here. Apps (web, api, worker) call these functions;
// only this package talks to Postgres, Resend and Telegram.

export * as schema from "./db/schema";
export { closeDb, getDb, hasDatabase, pingDb, runMigrations, type Db, type DbOrTx } from "./db/client";
export {
  CancelNotAllowedError,
  DomainError,
  ForbiddenError,
  IdempotencyConflictError,
  InvalidTransitionError,
  LocationNotFoundError,
  NotFoundError,
  OutOfStockError,
  RateLimitedError,
  SlotClosedError,
  ValidationError,
  type ErrorDetail,
} from "./services/errors";
export {
  ALLOWED_TRANSITIONS,
  canTransition,
  cancelOrder,
  cancelOrderAsCustomer,
  confirmOrder,
  createOrder,
  customerCanCancel,
  declineOrder,
  expireDueOrders,
  getCustomerOrder,
  getOrderForStatusPage,
  listCustomerOrders,
  markPickedUp,
  markReady,
  type ConfirmInput,
  type OrderActor,
  type OrderEnv,
  type OrderServiceOptions,
} from "./services/orders";
export { DEFAULT_OWNER_SETTINGS, getOwnerSettings } from "./services/settings";
export { checkQty, lineEstimateCents, orderEstimate, type QtyProblem } from "./services/pricing";
export { hashToken, MissingLinkSecretError, statusToken, tokensEqual } from "./services/links";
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
