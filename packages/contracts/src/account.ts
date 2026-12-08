// Signed-in customer: profile and order history (`/api/v1/me/*`, ADR-0003). Every query is filtered by
// the signed-in customer in core; another customer's order is 404.

import { z } from "zod";
import { Cents } from "./money";
import { LocationId } from "./locations";
import { CheckoutItem, OrderNumber, OrderStatus, OrderTime, UsPhone } from "./orders";

export const MeResponse = z.object({
  /** Verified sign-in email. */
  email: z.email(),
  /** null until the customer gives it (at checkout or on the profile page). */
  name: z.string().nullable(),
  /** E.164; null until given. */
  phone: z.string().nullable(),
  preferredLocationId: LocationId.nullable(),
  marketingOptIn: z.boolean(),
});
export type MeResponse = z.infer<typeof MeResponse>;

/** `PATCH /me`: only the fields sent change. The email is the sign-in identity and cannot change here. */
export const UpdateMeRequest = z
  .object({
    name: z.string().trim().min(1).max(80),
    phone: UsPhone,
    preferredLocationId: LocationId.nullable(),
    marketingOptIn: z.boolean(),
  })
  .partial()
  .refine((u) => Object.keys(u).length > 0, { message: "nothing to update" });
export type UpdateMeRequest = z.infer<typeof UpdateMeRequest>;

/** One row in the account's order history, newest first. */
export const OrderSummary = z.object({
  number: OrderNumber,
  status: OrderStatus,
  locationName: z.string(),
  requestedSlot: OrderTime,
  pickup: OrderTime.nullable(),
  estTotalCents: Cents,
  hasAskForPrice: z.boolean(),
  itemCount: z.number().int().positive(),
  createdAt: z.iso.datetime(),
});
export type OrderSummary = z.infer<typeof OrderSummary>;

export const MyOrdersQuery = z.object({
  /** Opaque cursor from the previous page. */
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type MyOrdersQuery = z.infer<typeof MyOrdersQuery>;

export const MyOrdersResponse = z.object({
  orders: z.array(OrderSummary),
  /** null = no more pages. */
  nextCursor: z.string().nullable(),
});
export type MyOrdersResponse = z.infer<typeof MyOrdersResponse>;

/**
 * `POST /me/orders/{number}/reorder`: the old order's lines that can be ordered again, ready for the cart
 * (prices come from the catalog, never from the old order). Lines that cannot are listed with a reason.
 */
export const ReorderResponse = z.object({
  locationId: LocationId,
  items: z.array(CheckoutItem),
  skipped: z.array(z.object({ name: z.string(), reason: z.enum(["unavailable", "options_changed"]) })),
});
export type ReorderResponse = z.infer<typeof ReorderResponse>;
