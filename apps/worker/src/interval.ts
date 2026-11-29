const DEFAULT_SECONDS = 60;
const MIN_SECONDS = 5;

/** Parses WORKER_INTERVAL_SECONDS into milliseconds. Invalid or missing -> 60 s; minimum 5 s. */
export function intervalMs(raw: string | undefined): number {
  const seconds = raw?.trim() ? Number(raw) : Number.NaN;
  if (!Number.isFinite(seconds)) return DEFAULT_SECONDS * 1000;
  return Math.max(MIN_SECONDS, seconds) * 1000;
}
