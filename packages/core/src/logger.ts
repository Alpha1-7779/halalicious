import pino from "pino";

/** JSON logs to stdout; Render, Railway and Cloud Run all collect stdout. */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { service: process.env.SERVICE_NAME ?? "app" },
  timestamp: pino.stdTimeFunctions.isoTime,
});

export type Logger = typeof logger;

const REDACTIONS: [RegExp, string][] = [
  // postgres://user:secret@host -> postgres://***:***@host
  [/([a-z][a-z0-9+.-]*:\/\/)[^\s:@/]+:[^\s@/]+@/gi, "$1***:***@"],
  // password=…, token: …, api_key=…, authorization=…
  [/\b(password|passwd|pwd|secret|token|api[_-]?key|authorization)\b(\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s,;&]+)/gi, "$1$2***"],
  [/\bBearer\s+[\w.~+/-]+=*/gi, "Bearer ***"],
  // Drizzle appends query parameters, which can hold customer data from Step 3 on.
  [/\nparams:[\s\S]*$/, "\nparams: [redacted]"],
];

function redact(text: string): string {
  return REDACTIONS.reduce((s, [pattern, replacement]) => s.replace(pattern, replacement), text);
}

// Postgres error fields that describe what failed without carrying data values.
const PG_FIELDS = ["code", "severity", "routine", "constraint", "table", "column", "schema"] as const;

export interface SafeError {
  type: string;
  message: string;
  stack?: string;
  code?: string;
  [pgField: string]: unknown;
}

/**
 * Error details that are safe to log: type, redacted message, stack frames (without the message
 * line) and allowlisted Postgres fields, plus the same for `cause`. Never pass a raw Error from a
 * request handler to the logger; its message and properties can contain secrets or customer data.
 */
export function safeError(err: unknown, depth = 0): SafeError {
  if (!(err instanceof Error)) return { type: typeof err, message: "non-Error value thrown" };
  const out: SafeError = { type: err.name, message: redact(err.message) };
  const frames = err.stack?.split("\n").filter((line) => line.trimStart().startsWith("at "));
  if (frames?.length) out.stack = frames.join("\n");
  const fields = err as unknown as Record<string, unknown>;
  for (const key of PG_FIELDS) {
    if (typeof fields[key] === "string") out[key] = fields[key];
  }
  if (err.cause !== undefined && depth < 2) out.cause = safeError(err.cause, depth + 1);
  return out;
}
