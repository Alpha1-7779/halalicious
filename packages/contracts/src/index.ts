// Shared request/response shapes for web <-> api.
// The web app and the api import the same schemas, so a change breaks typecheck on both sides.

import { z } from "zod";

export const HealthResponse = z.object({
  status: z.enum(["ok", "error"]),
  service: z.string(),
});
export type HealthResponse = z.infer<typeof HealthResponse>;

export const ReadyResponse = z.object({
  status: z.enum(["ok", "error"]),
  db: z.boolean(),
});
export type ReadyResponse = z.infer<typeof ReadyResponse>;

export const MetaResponse = z.object({
  name: z.string(),
  version: z.string(),
  time: z.string(),
  timezone: z.string(),
});
export type MetaResponse = z.infer<typeof MetaResponse>;

export const ErrorResponse = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    /** Validation issues, only for `VALIDATION`. */
    details: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  }),
});
export type ErrorResponse = z.infer<typeof ErrorResponse>;

/** Error codes the API returns in `error.code`, with the HTTP status each one uses. */
export const ERROR_STATUS = {
  VALIDATION: 400,
  /** Cloudflare Turnstile check failed at checkout or sign-in. */
  TURNSTILE_FAILED: 400,
  UNAUTHORIZED: 401,
  /** Signed in, but the role or location does not allow this. */
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  LOCATION_NOT_FOUND: 404,
  /** The pickup slot is full, past its cut-off, unpublished or closed. */
  SLOT_CLOSED: 409,
  /** Not enough stock for a line (`details` names it). */
  OUT_OF_STOCK: 409,
  /** The order's status does not allow this change. */
  INVALID_TRANSITION: 409,
  /** `customer_cancel` does not allow an online cancel now; the page shows "Call or text". */
  CANCEL_NOT_ALLOWED: 409,
  /** The same Idempotency-Key was sent with a different request. */
  IDEMPOTENCY_CONFLICT: 409,
  /** Too many orders from one phone today, or too many sign-in codes. */
  RATE_LIMITED: 429,
  INTERNAL: 500,
} as const;
export type ErrorCode = keyof typeof ERROR_STATUS;
export const ERROR_CODES = Object.keys(ERROR_STATUS) as ErrorCode[];

/** The business runs on Arizona time (no daylight saving). */
export const BUSINESS_TIMEZONE = "America/Phoenix";

export * from "./money";
export * from "./time";
export * from "./locations";
export * from "./catalog";
export * from "./site";
export * from "./orders";
export * from "./account";
export * from "./settings";
export * from "./outbox";
