import pino from "pino";

/** JSON logs to stdout; Render, Railway and Cloud Run all collect stdout. */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { service: process.env.SERVICE_NAME ?? "app" },
  timestamp: pino.stdTimeFunctions.isoTime,
  // Every `{ err }` field passes through safeError, so no call site can log a raw message.
  serializers: { err: (err: unknown) => safeError(err) },
});

export type Logger = typeof logger;

// Diagnostic fields are logged only when they match these shapes, so free text never gets through.
const IDENTIFIER = /^[A-Za-z_][\w$.-]{0,127}$/; // table, column, constraint, schema, routine names
const FIELD_RULES = {
  code: /^(?:[0-9A-Z]{5}|E[A-Z0-9_]{1,40}|ERR_[A-Z0-9_]{1,60})$/, // SQLSTATE, Node errno, Node ERR_*
  severity: /^(?:ERROR|FATAL|PANIC|WARNING|NOTICE|DEBUG|INFO|LOG)$/,
  routine: IDENTIFIER,
  constraint: IDENTIFIER,
  table: IDENTIFIER,
  column: IDENTIFIER,
  schema: IDENTIFIER,
} as const;
const ERROR_NAME = /^[A-Za-z][\w$]{0,63}$/;
// "    at fn (file:line:col)" or "    at file:line:col"
const STACK_FRAME = /^\s+at (?:[\w$.<>[\] -]{1,200} \()?(?:file:\/\/|node:|[A-Za-z]:|\/)[^()\s]*:\d+:\d+\)?$/;

export interface SafeError {
  /** Error class name, e.g. "Error", "DrizzleQueryError". */
  type: string;
  /** Always the same text: the real message is never logged (it can hold secrets or customer data). */
  message: "details withheld";
  stack?: string;
  code?: string;
  severity?: string;
  routine?: string;
  constraint?: string;
  table?: string;
  column?: string;
  schema?: string;
  cause?: SafeError;
}

/**
 * Error details that are safe to log. The message, `detail`, `hint`, query text and parameters are
 * dropped because any of them can contain secrets or customer data in ordinary prose. What remains:
 * the class name, stack frames (file:line only), and diagnostic fields that match a strict shape,
 * plus the same for up to two levels of `cause`. Use with a request id to find the failing call.
 */
export function safeError(err: unknown, depth = 0): SafeError {
  if (!(err instanceof Error)) return { type: "NonError", message: "details withheld" };
  const out: SafeError = {
    type: ERROR_NAME.test(err.name) ? err.name : "Error",
    message: "details withheld",
  };
  const frames = err.stack?.split("\n").filter((line) => STACK_FRAME.test(line));
  if (frames?.length) out.stack = frames.join("\n");
  const fields = err as unknown as Record<string, unknown>;
  for (const [key, rule] of Object.entries(FIELD_RULES) as [keyof typeof FIELD_RULES, RegExp][]) {
    const value = fields[key];
    if (typeof value === "string" && rule.test(value)) out[key] = value;
  }
  if (err.cause !== undefined && depth < 2) out.cause = safeError(err.cause, depth + 1);
  return out;
}
