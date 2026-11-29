// Scheduled work the worker runs every pass.
// Step 1: placeholders that report what they would do.
// Step 3 fills in the outbox sender; Step 3–4 add reminders and order expiry.

import { hasDatabase, pingDb } from "../db/client";
import type { Logger } from "../logger";

export interface JobResult {
  db: boolean;
  outboxSent: number;
  remindersSent: number;
  ordersExpired: number;
}

export async function runScheduledJobs(log: Logger): Promise<JobResult> {
  const db = hasDatabase() ? await pingDb() : false;
  if (hasDatabase() && !db) {
    log.warn("database not reachable; skipping this pass");
  }

  const result: JobResult = {
    db,
    outboxSent: 0, // Step 3: send due outbox rows via Resend and Telegram
    remindersSent: 0, // Step 3: nudge the owner about unconfirmed orders
    ordersExpired: 0, // Step 3: expire orders whose slot has passed
  };
  log.info(result, "scheduled jobs pass complete");
  return result;
}
