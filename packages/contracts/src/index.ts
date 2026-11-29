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
  }),
});
export type ErrorResponse = z.infer<typeof ErrorResponse>;

/** All money is stored and passed as integer cents. */
export const Cents = z.number().int().nonnegative();

/** 1250 -> "$12.50" */
export function formatUsd(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

/** The business runs on Arizona time (no daylight saving). */
export const BUSINESS_TIMEZONE = "America/Phoenix";
