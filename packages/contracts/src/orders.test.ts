import { describe, expect, it } from "vitest";
import {
  Cart,
  CheckoutRequest,
  CreateOrderResponse,
  ERROR_CODES,
  ERROR_STATUS,
  IdempotencyKey,
  MeResponse,
  OrderNumber,
  OrderView,
  UpdateMeRequest,
  formatOrderNumber,
  orderYear,
  toE164Us,
} from "./index";

const productId = "0b6c3a52-7f0e-4d3c-9a43-2f6f9d1e5a10";

const checkout = {
  locationId: "chandler",
  slotStartsAt: "2026-12-12T17:30:00.000Z",
  customer: { name: " Jane Example ", phone: "(480) 555-0101", email: " Jane@Example.com " },
  note: "Please trim the fat.",
  items: [{ productId, qty: 1.5, options: { cut: "Curry cut" } }],
  turnstileToken: "test-token",
};

describe("order numbers", () => {
  it("formats YY- plus at least four digits", () => {
    expect(formatOrderNumber(2026, 1)).toBe("26-0001");
    expect(formatOrderNumber(2027, 1)).toBe("27-0001");
    expect(formatOrderNumber(2026, 9999)).toBe("26-9999");
    expect(formatOrderNumber(2026, 10000)).toBe("26-10000");
  });

  it("rejects a sequence below 1 or a fractional one", () => {
    expect(() => formatOrderNumber(2026, 0)).toThrow(RangeError);
    expect(() => formatOrderNumber(2026, 1.5)).toThrow(RangeError);
  });

  it("uses the Arizona year: 11:30 PM Dec 31 in Phoenix is still that year", () => {
    expect(orderYear(new Date("2027-01-01T06:30:00Z"))).toBe(2026);
    expect(orderYear(new Date("2027-01-01T07:00:00Z"))).toBe(2027);
  });

  it("accepts only the database format", () => {
    expect(OrderNumber.safeParse("26-0001").success).toBe(true);
    expect(OrderNumber.safeParse("26-10000").success).toBe(true);
    for (const bad of ["1042", "26-001", "2026-0001", "26-00a1"]) expect(OrderNumber.safeParse(bad).success).toBe(false);
  });
});

describe("toE164Us", () => {
  it("normalises common US formats", () => {
    for (const input of ["(480) 555-0101", "480-555-0101", "480.555.0101", "+1 480 555 0101", "14805550101"]) {
      expect(toE164Us(input)).toBe("+14805550101");
    }
  });

  it("rejects short, foreign, letter and invalid-area numbers", () => {
    for (const input of ["555-0101", "+44 20 7946 0958", "480-555-01O1", "(180) 555-0101", ""]) {
      expect(toE164Us(input)).toBeNull();
    }
  });
});

describe("CheckoutRequest", () => {
  it("accepts a guest checkout and normalises name, phone and email", () => {
    const parsed = CheckoutRequest.parse(checkout);
    expect(parsed.customer).toEqual({ name: "Jane Example", phone: "+14805550101", email: "jane@example.com" });
  });

  it("drops prices and totals sent by the browser instead of trusting them", () => {
    const withPrices = {
      ...checkout,
      estTotalCents: 1,
      items: [{ ...checkout.items[0], unitPriceCents: 1, lineEstCents: 1 }],
    };
    const parsed = CheckoutRequest.parse(withPrices);
    expect(parsed).not.toHaveProperty("estTotalCents");
    expect(parsed.items[0]).toEqual({ productId, qty: 1.5, options: { cut: "Curry cut" } });
  });

  it("defaults options to none", () => {
    const parsed = CheckoutRequest.parse({ ...checkout, items: [{ productId, qty: 2 }] });
    expect(parsed.items[0]?.options).toEqual({});
  });

  it("rejects an empty cart, a zero or over-50 quantity, a bad phone and a missing Turnstile token", () => {
    const cases = [
      { ...checkout, items: [] },
      { ...checkout, items: [{ productId, qty: 0 }] },
      { ...checkout, items: [{ productId, qty: 50.5 }] },
      { ...checkout, items: [{ productId, qty: 1.005 }] },
      { ...checkout, customer: { ...checkout.customer, phone: "555-0101" } },
      { ...checkout, customer: { ...checkout.customer, email: "not-an-email" } },
      { ...checkout, customer: { ...checkout.customer, name: "   " } },
      { ...checkout, turnstileToken: "" },
      { ...checkout, slotStartsAt: "Saturday 10:30" },
      { ...checkout, locationId: "Chandler Truck" },
    ];
    for (const c of cases) expect(CheckoutRequest.safeParse(c).success).toBe(false);
  });

  it("leaves ½ lb step checks to the orders service (it knows the product)", () => {
    // 1.25 lb is rejected by core with VALIDATION; the shape itself is fine.
    expect(CheckoutRequest.safeParse({ ...checkout, items: [{ productId, qty: 1.25 }] }).success).toBe(true);
  });
});

describe("IdempotencyKey", () => {
  it("accepts a UUID and rejects short or odd keys", () => {
    expect(IdempotencyKey.safeParse("3f1c2b7e-1d2a-4c55-9a77-0f6c1b9b2e11").success).toBe(true);
    expect(IdempotencyKey.safeParse("abc").success).toBe(false);
    expect(IdempotencyKey.safeParse("has spaces in it, sadly").success).toBe(false);
  });
});

describe("Cart", () => {
  it("round-trips a stored cart and rejects an old version", () => {
    const cart = {
      version: 1,
      locationId: "mesa",
      lines: [{ productId, qty: 0.5, options: {}, name: "Goat (bone-in)", unit: "lb", priceCents: 1299 }],
    };
    expect(Cart.parse(cart)).toEqual(cart);
    expect(Cart.safeParse({ ...cart, version: 0 }).success).toBe(false);
  });
});

const order = {
  number: "26-0001",
  status: "pending",
  location: { id: "chandler", name: "Chandler Truck", address: "1 Example St, Chandler, AZ 85249" },
  requestedSlot: { startsAt: "2026-12-12T17:30:00.000Z", label: "Sat, Dec 12, 10:30 AM" },
  pickup: null,
  items: [
    { name: "Goat (bone-in)", unit: "lb", qty: 1.5, options: { cut: "Curry cut" }, unitPriceCents: 1299, lineEstCents: 1949, availability: "ok" },
    { name: "Whole lamb", unit: "pc", qty: 1, options: {}, unitPriceCents: null, lineEstCents: null, availability: "ok" },
  ],
  estTotalCents: 1949,
  hasAskForPrice: true,
  customerNote: null,
  statusReason: null,
  paymentStatus: "unpaid",
  canCancel: false,
  createdAt: "2026-12-07T18:00:00.000Z",
  confirmedAt: null,
};

describe("OrderView and CreateOrderResponse", () => {
  it("accepts a pending order with an Ask-for-price line", () => {
    expect(OrderView.safeParse(order).success).toBe(true);
  });

  it("rejects an unknown status and a fractional cent", () => {
    expect(OrderView.safeParse({ ...order, status: "shipped" }).success).toBe(false);
    expect(OrderView.safeParse({ ...order, estTotalCents: 19.49 }).success).toBe(false);
  });

  it("requires a long status token", () => {
    expect(CreateOrderResponse.safeParse({ order, statusToken: "short" }).success).toBe(false);
    expect(CreateOrderResponse.safeParse({ order, statusToken: "a".repeat(43) }).success).toBe(true);
  });
});

describe("account", () => {
  it("accepts a new customer with no name or phone yet", () => {
    const me = { email: "jane@example.com", name: null, phone: null, preferredLocationId: null, marketingOptIn: false };
    expect(MeResponse.safeParse(me).success).toBe(true);
  });

  it("updates only what is sent, normalises the phone and rejects an empty update or an email change", () => {
    expect(UpdateMeRequest.parse({ phone: "480-555-0102" })).toEqual({ phone: "+14805550102" });
    expect(UpdateMeRequest.safeParse({}).success).toBe(false);
    expect(UpdateMeRequest.safeParse({ email: "other@example.com" }).success).toBe(false);
  });
});

describe("error codes", () => {
  it("maps every code to an HTTP status", () => {
    expect(ERROR_CODES).toContain("SLOT_CLOSED");
    expect(ERROR_STATUS.SLOT_CLOSED).toBe(409);
    expect(ERROR_STATUS.RATE_LIMITED).toBe(429);
    for (const code of ERROR_CODES) expect(ERROR_STATUS[code]).toBeGreaterThanOrEqual(400);
  });
});
