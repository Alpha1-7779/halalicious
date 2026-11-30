import type { ErrorResponse } from "@halalicious/contracts";
import type { Context } from "hono";
import type { ZodError } from "zod";

/** 400 `VALIDATION` with one entry per problem. */
export function validationError(c: Context, error: ZodError) {
  return c.json<ErrorResponse>(
    {
      error: {
        code: "VALIDATION",
        message: "Invalid request",
        details: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
    },
    400,
  );
}

/** HTTP status for each domain error code (api-endpoint skill). Unknown codes are 500. */
export const DOMAIN_ERROR_STATUS: Record<string, 400 | 404 | 409> = {
  LOCATION_NOT_FOUND: 404,
};
