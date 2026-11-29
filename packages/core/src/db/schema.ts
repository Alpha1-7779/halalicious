// Database schema. Step 1 ships only `settings`; catalog, schedule, orders,
// stock and outbox tables arrive in Steps 2–4 (see the architecture doc).

import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** Business settings as key/value pairs (cut-off hours, reminder delay, contact numbers). */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
