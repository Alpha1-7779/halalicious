import pino from "pino";

/** JSON logs to stdout; Render, Railway and Cloud Run all collect stdout. */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { service: process.env.SERVICE_NAME ?? "app" },
  timestamp: pino.stdTimeFunctions.isoTime,
});

export type Logger = typeof logger;
