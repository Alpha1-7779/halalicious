export interface PriceFields {
  priceCents: number | null;
  specialPriceCents: number | null;
  specialStartsAt: Date | null;
  specialEndsAt: Date | null;
}

export interface EffectivePrice {
  /** Price to charge now; null = "Ask for price". */
  priceCents: number | null;
  /** Regular price for the strike-through; set only while a special is active. */
  regularPriceCents: number | null;
  specialEndsAt: string | null;
}

/**
 * A special is active when it is set, lower than the regular price, and
 * `specialStartsAt <= now < specialEndsAt` (a null bound is open).
 */
export function isSpecialActive(p: PriceFields, now: Date): boolean {
  if (p.specialPriceCents === null || p.priceCents === null) return false;
  if (p.specialPriceCents >= p.priceCents) return false;
  const t = now.getTime();
  if (p.specialStartsAt && t < p.specialStartsAt.getTime()) return false;
  if (p.specialEndsAt && t >= p.specialEndsAt.getTime()) return false;
  return true;
}

export function effectivePrice(p: PriceFields, now: Date): EffectivePrice {
  if (!isSpecialActive(p, now)) return { priceCents: p.priceCents, regularPriceCents: null, specialEndsAt: null };
  return {
    priceCents: p.specialPriceCents,
    regularPriceCents: p.priceCents,
    specialEndsAt: p.specialEndsAt?.toISOString() ?? null,
  };
}
