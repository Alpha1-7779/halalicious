// Rule-level failures. Each carries a `code` from contracts `ERROR_STATUS`; the API maps it to an HTTP status
// and a customer-safe message. Messages never contain personal data or secrets.

import type { ErrorCode } from "@halalicious/contracts";

/** One problem with one field, e.g. `{ path: "items.1.qty", message: "Choose ½ lb steps" }`. */
export interface ErrorDetail {
  path: string;
  message: string;
}

/** A rule-level failure the API maps to an HTTP status by `code`. */
export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: ErrorDetail[],
  ) {
    super(message);
    this.name = "DomainError";
  }
}

/** Input that can never succeed as sent (bad quantity, unknown item or option). */
export class ValidationError extends DomainError {
  constructor(details: ErrorDetail[]) {
    super("VALIDATION", "Some items in the order need a change", details);
    this.name = "ValidationError";
  }
}

/** Not enough stock for one line (spec Rule 14). `productId` names the line for the customer message. */
export class OutOfStockError extends DomainError {
  constructor(
    readonly productId: string,
    details?: ErrorDetail[],
  ) {
    super("OUT_OF_STOCK", "Not enough stock for this item", details);
    this.name = "OutOfStockError";
  }
}

/** Unknown, hidden or deleted location. Same error for all three, so hidden stops don't leak. */
export class LocationNotFoundError extends DomainError {
  constructor(readonly locationId: string) {
    super("LOCATION_NOT_FOUND", "Location not found");
    this.name = "LocationNotFoundError";
  }
}

/** Unknown order, wrong status token, or another customer's order: always the same answer (Rule 20). */
export class NotFoundError extends DomainError {
  constructor() {
    super("NOT_FOUND", "Not found");
    this.name = "NotFoundError";
  }
}

/** The pickup slot is full, past its cut-off, unpublished or closed (Rule 7). */
export class SlotClosedError extends DomainError {
  constructor() {
    super("SLOT_CLOSED", "That pickup time is no longer available");
    this.name = "SlotClosedError";
  }
}

/** The order's status does not allow this change (Rule 1). */
export class InvalidTransitionError extends DomainError {
  constructor(
    readonly from: string,
    readonly to: string,
  ) {
    super("INVALID_TRANSITION", `An order that is ${from} cannot become ${to}`);
    this.name = "InvalidTransitionError";
  }
}

/** `customer_cancel` does not allow an online cancel now; the page shows "Call or text". */
export class CancelNotAllowedError extends DomainError {
  constructor() {
    super("CANCEL_NOT_ALLOWED", "This order can no longer be cancelled online. Please call or text us.");
    this.name = "CancelNotAllowedError";
  }
}

/** The same Idempotency-Key arrived with a different checkout. */
export class IdempotencyConflictError extends DomainError {
  constructor() {
    super("IDEMPOTENCY_CONFLICT", "This checkout was already used for a different order");
    this.name = "IdempotencyConflictError";
  }
}

/** Too many orders from one phone today (`orders_per_phone_per_day`). */
export class RateLimitedError extends DomainError {
  constructor() {
    super("RATE_LIMITED", "Too many orders from this phone today. Please call or text us.");
    this.name = "RateLimitedError";
  }
}

/** A blocked customer, or an action the caller may not take. */
export class ForbiddenError extends DomainError {
  constructor() {
    super("FORBIDDEN", "This action is not allowed. Please call or text us.");
    this.name = "ForbiddenError";
  }
}
