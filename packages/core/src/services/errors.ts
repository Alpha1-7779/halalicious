/** A rule-level failure the API maps to an HTTP status by `code`. */
export class DomainError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

/** Not enough stock for one line (spec Rule 14). `productId` names the line for the customer message. */
export class OutOfStockError extends DomainError {
  constructor(readonly productId: string) {
    super("OUT_OF_STOCK", "Not enough stock for this item");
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
