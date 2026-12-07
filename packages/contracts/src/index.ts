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

/** Error codes the API returns in `error.code`. */
export const ERROR_CODES = ["VALIDATION", "UNAUTHORIZED", "NOT_FOUND", "LOCATION_NOT_FOUND", "INTERNAL"] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** The business runs on Arizona time (no daylight saving). */
export const BUSINESS_TIMEZONE = "America/Phoenix";

export * from "./money";
export * from "./time";
export * from "./locations";
export * from "./catalog";
export * from "./site";
