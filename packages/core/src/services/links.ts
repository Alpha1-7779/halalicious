// Secret link tokens (spec Decision 4). The customer's status-page token is derived from a server secret and the
// order id, so it is never stored: every email for an order carries the same working link and an idempotent
// checkout retry returns it again. Only its SHA-256 hash is kept (orders.public_token_hash) for lookups.

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/** Minimum length of ORDER_LINK_SECRET; Render generates a long random value. */
export const MIN_LINK_SECRET_LENGTH = 32;

export class MissingLinkSecretError extends Error {
  constructor() {
    super(`ORDER_LINK_SECRET must be set to at least ${MIN_LINK_SECRET_LENGTH} characters`);
    this.name = "MissingLinkSecretError";
  }
}

/** The status-page token for an order: base64url(HMAC-SHA256(secret, "order-status:" + orderId)), 43 chars. */
export function statusToken(orderId: string, secret: string | undefined): string {
  if (!secret || secret.length < MIN_LINK_SECRET_LENGTH) throw new MissingLinkSecretError();
  return createHmac("sha256", secret).update(`order-status:${orderId}`).digest("base64url");
}

/** SHA-256 hex of a token: the only form a token is ever stored in. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Constant-time comparison of two token hashes (or any two strings). */
export function tokensEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
