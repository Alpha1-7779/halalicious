import { timingSafeEqual } from "node:crypto";
import { BUSINESS_TIMEZONE, type ErrorResponse, type HealthResponse, type MetaResponse, type ReadyResponse } from "@halalicious/contracts";
import { DomainError, logger, pingDb } from "@halalicious/core";
import { Hono } from "hono";
import { requestId, type RequestIdVariables } from "hono/request-id";
import { catalogRoutes } from "./routes/catalog";
import { DOMAIN_ERROR_STATUS } from "./routes/http";
import { locationRoutes } from "./routes/locations";
import { siteRoutes } from "./routes/site";
import { coreServices, type ApiServices } from "./routes/services";

export interface AppOptions {
  /** Shared secret the web app sends in `x-service-token`. Unset = no check (local dev only). */
  serviceToken?: string;
  version?: string;
  /** Core services the routes call; tests pass fakes. */
  services?: ApiServices;
}

function tokensMatch(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createApp(options: AppOptions = {}) {
  const services = options.services ?? coreServices;
  const app = new Hono<{ Variables: RequestIdVariables }>();

  app.use("*", requestId());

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

  v1.route("/", locationRoutes(services));
  v1.route("/", catalogRoutes(services));
  v1.route("/", siteRoutes(services));

  app.route("/api/v1", v1);

  app.notFound((c) => c.json<ErrorResponse>({ error: { code: "NOT_FOUND", message: "Not found" } }, 404));

  // Domain errors map to their status; anything else is logged and hidden behind a generic 500.
  app.onError((err, c) => {
    if (err instanceof DomainError) {
      const status = DOMAIN_ERROR_STATUS[err.code];
      if (status) return c.json<ErrorResponse>({ error: { code: err.code, message: err.message } }, status);
    }
    const id = c.get("requestId");
    // The logger's `err` serializer scrubs messages (secrets, customer data). Pass the error itself: running
    // safeError here as well would erase the type and stack. Path only, no query string.
    logger.error({ err, requestId: id, method: c.req.method, path: c.req.path }, "unhandled api error");
    return c.json<ErrorResponse>(
      { error: { code: "INTERNAL", message: `Something went wrong (request ${id})` } },
      500,
    );
  });

  return app;
}
