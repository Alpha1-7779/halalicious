import { z } from "zod";

/** All money is stored and passed as integer cents. */
export const Cents = z.number().int().nonnegative();

/** 1250 -> "$12.50" */
export function formatUsd(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}
