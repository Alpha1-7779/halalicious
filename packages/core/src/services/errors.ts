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

/** Unknown, hidden or deleted location. Same error for all three, so hidden stops don't leak. */
export class LocationNotFoundError extends DomainError {
  constructor(readonly locationId: string) {
    super("LOCATION_NOT_FOUND", "Location not found");
    this.name = "LocationNotFoundError";
  }
}
