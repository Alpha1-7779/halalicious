import { describe, expect, it } from "vitest";
import { checkQty, lineEstimateCents, orderEstimate } from "./pricing";

const lb = { unit: "lb", minQty: 0.5, stepQty: 0.5 } as const;
const pc = { unit: "pc", minQty: 1, stepQty: 1 } as const;

describe("checkQty", () => {
  it("accepts ½ lb steps from the minimum", () => {
    for (const q of [0.5, 1, 1.5, 2, 49.5, 50]) expect(checkQty(lb, q)).toBeNull();
  });

  it("rejects 1.25 lb, below the minimum, over 50 and odd input", () => {
    expect(checkQty(lb, 1.25)).toBe("not_a_step");
    expect(checkQty(lb, 0.25)).toBe("below_min");
    expect(checkQty(lb, 50.5)).toBe("too_many");
    expect(checkQty(lb, 1.005)).toBe("invalid");
    expect(checkQty(lb, 0)).toBe("invalid");
    expect(checkQty(lb, Number.NaN)).toBe("invalid");
  });

  it("needs a whole multiple of the step (Rule 5), not steps counted from the minimum", () => {
    const fromTwo = { unit: "lb", minQty: 2, stepQty: 1 } as const;
    expect(checkQty(fromTwo, 3)).toBeNull();
    expect(checkQty(fromTwo, 2.5)).toBe("not_a_step");
    const odd = { unit: "lb", minQty: 1.5, stepQty: 1 } as const;
    expect(checkQty(odd, 2)).toBeNull();
    expect(checkQty(odd, 2.5)).toBe("not_a_step");
    expect(checkQty(odd, 1)).toBe("below_min");
  });

  it("keeps pieces and packs whole", () => {
    expect(checkQty(pc, 3)).toBeNull();
    expect(checkQty(pc, 1.5)).toBe("not_whole");
    expect(checkQty({ unit: "pack", minQty: 1, stepQty: 1 }, 2.5)).toBe("not_whole");
  });

  it("avoids floating-point remainders (0.1 + 0.2 style steps)", () => {
    const tenth = { unit: "lb", minQty: 0.1, stepQty: 0.1 } as const;
    expect(checkQty(tenth, 0.3)).toBeNull();
    expect(checkQty(tenth, 0.7)).toBeNull();
  });
});

describe("lineEstimateCents", () => {
  it("multiplies and rounds once to whole cents", () => {
    expect(lineEstimateCents(1299, 1.5)).toBe(1949); // 1948.5 -> 1949
    expect(lineEstimateCents(1299, 2)).toBe(2598);
    expect(lineEstimateCents(999, 0.5)).toBe(500); // 499.5 -> 500
    expect(lineEstimateCents(1, 0.5)).toBe(1);
  });

  it("is null for Ask for price", () => {
    expect(lineEstimateCents(null, 2)).toBeNull();
  });
});

describe("orderEstimate", () => {
  it("adds priced available lines and flags Ask for price", () => {
    expect(orderEstimate([
      { lineEstCents: 1949, available: true },
      { lineEstCents: 899, available: true },
      { lineEstCents: null, available: true },
      { lineEstCents: 5000, available: false },
    ])).toEqual({ estTotalCents: 2848, hasAskForPrice: true });
  });

  it("ignores an unavailable Ask-for-price line", () => {
    expect(orderEstimate([{ lineEstCents: null, available: false }])).toEqual({ estTotalCents: 0, hasAskForPrice: false });
  });
});
