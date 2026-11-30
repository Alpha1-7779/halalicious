/**
 * Reads an integer setting from an environment variable value.
 * Missing, blank or non-numeric values use `fallback`, so a variable left empty on a
 * hosting dashboard never turns into 0. Results below `min` are raised to `min`.
 */
export function envInt(raw: string | undefined, fallback: number, min = 0): number {
  const value = raw?.trim() ? Number(raw) : Number.NaN;
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.trunc(value));
}
