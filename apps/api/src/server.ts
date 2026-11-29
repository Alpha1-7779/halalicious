import { serve } from "@hono/node-server";
import { closeDb, logger } from "@halalicious/core";
import { createApp } from "./app";

const port = Number(process.env.PORT ?? 4000);
const hostname = process.env.HOST ?? "0.0.0.0";

if (!process.env.API_SERVICE_TOKEN && process.env.NODE_ENV === "production") {
  logger.error("API_SERVICE_TOKEN must be set in production");
  process.exit(1);
}

const app = createApp({
  serviceToken: process.env.API_SERVICE_TOKEN,
  version: process.env.APP_VERSION,
});

const server = serve({ fetch: app.fetch, port, hostname }, (info) => {
  logger.info({ port: info.port, hostname }, "api listening");
});

async function shutdown(signal: string) {
  logger.info({ signal }, "api shutting down");
  server.close();
  await closeDb();
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
