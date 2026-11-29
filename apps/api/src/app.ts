import { timingSafeEqual } from "node:crypto";
import { BUSINESS_TIMEZONE, type ErrorResponse, type HealthResponse, type MetaResponse, type ReadyResponse } from "@halalicious/contracts";
import { pingDb } from "@halalicious/core";
import { Hono } from "hono";

export interface AppOptions {
  /** Shared secret the web app sends in `x-service-token`. Unset = no check (local dev only). */
  serviceToken?: string;
  version?: string;
}

function tokensMatch(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createApp(options: AppOptions = {}) {
  const app = new Hono();

  // Liveness: the process is up. Used by Render's health check.
  app.get("/health", (c) => c.json<HealthResponse>({ status: "ok", service: "api" }));

  // Readiness: the database answers.
  app.get("/ready", async (c) => {
    const db = await pingDb();
    return c.json<ReadyResponse>({ status: db ? "ok" : "error", db }, db ? 200 : 503);
  });

  const v1 = new Hono();

  // Only the web app (and later the owner tools) may call /api/v1.
  v1.use("*", async (c, next) => {
    const expected = options.serviceToken;
    if (expected) {
      const given = c.req.header("x-service-token") ?? "";
      if (!tokensMatch(given, expected)) {
        return c.json<ErrorResponse>(
          { error: { code: "UNAUTHORIZED", message: "Missing or invalid service token" } },
          401,
        );
      }
    }
    await next();
  });

  v1.get("/meta", (c) =>
    c.json<MetaResponse>({
      name: "halalicious-api",
      version: options.version ?? "dev",
      time: new Date().toISOString(),
      timezone: BUSINESS_TIMEZONE,
    }),
  );

  app.route("/api/v1", v1);

  app.notFound((c) => c.json<ErrorResponse>({ error: { code: "NOT_FOUND", message: "Not found" } }, 404));

  return app;
}
