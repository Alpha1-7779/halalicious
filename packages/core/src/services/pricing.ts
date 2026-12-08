// Quantity rules and estimates (spec Rules 4-5, tracker T10). Pure functions: the orders service calls them
// with prices it loaded from the database (golden rule 6). Money is integer cents (golden rule 4).

import { MAX_LINE_QTY, type Unit } from "@halalicious/contracts";

export interface QtyRules {
  unit: Unit;
  /** Smallest quantity, in `unit` (0.5 for lb, 1 for pc and pack). */
  minQty: number;
  /** Increment from `minQty`, in `unit`. */
  stepQty: number;
}

export type QtyProblem = "below_min" | "not_a_step" | "too_many" | "not_whole" | "invalid";

/** A quantity in hundredths of a unit, or null if it has more than two decimals or is not a finite positive number. */
function hundredths(value: number): number | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  const scaled = Math.round(value * 100);
  return Math.abs(value * 100 - scaled) < 1e-6 ? scaled : null;
}

/**
 * Checks a line quantity: at least `minQty`, `minQty` plus a whole number of `stepQty` steps, at most
 * MAX_LINE_QTY, whole numbers for pc and pack. Integer arithmetic in hundredths, so 1.5 / 0.5 never hits a
 * floating-point remainder. Returns null when the quantity is fine.
 */
export function checkQty(rules: QtyRules, qty: number): QtyProblem | null {
  const q = hundredths(qty);
  const min = hundredths(rules.minQty);
  const step = hundredths(rules.stepQty);
  if (q === null || min === null || step === null) return "invalid";
  if (rules.unit !== "lb" && q % 100 !== 0) return "not_whole";
  if (q > MAX_LINE_QTY * 100) return "too_many";
  if (q < min) return "below_min";
  if ((q - min) % step !== 0) return "not_a_step";
  return null;
}

/** Estimated line total: round(unit price x qty) cents; null for "Ask for price" (priced at pickup). */
export function lineEstimateCents(unitPriceCents: number | null, qty: number): number | null {
  if (unitPriceCents === null) return null;
  // qty has at most two decimals: multiply in hundredths, then round once to whole cents.
  const q = hundredths(qty);
  if (q === null) throw new RangeError(`invalid quantity ${qty}`);
  return Math.round((unitPriceCents * q) / 100);
}

export interface EstimateLine {
  lineEstCents: number | null;
  /** Lines removed at confirm are not charged. */
  available: boolean;
}

/** Order estimate: the sum of priced, available lines; `hasAskForPrice` when an available line is priced at pickup. */
export function orderEstimate(lines: readonly EstimateLine[]): { estTotalCents: number; hasAskForPrice: boolean } {
  let estTotalCents = 0;
  let hasAskForPrice = false;
  for (const line of lines) {
    if (!line.available) continue;
    if (line.lineEstCents === null) hasAskForPrice = true;
    else estTotalCents += line.lineEstCents;
  }
  return { estTotalCents, hasAskForPrice };
}
