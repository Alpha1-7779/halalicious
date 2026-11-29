import { afterEach, describe, expect, it } from "vitest";
import { hasDatabase, logger, pingDb, runScheduledJobs } from "./index";

const saved = process.env.DATABASE_URL;
afterEach(() => {
  if (saved === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = saved;
});

describe("database helpers without a database", () => {
  it("reports no database and a failed ping instead of throwing", async () => {
    delete process.env.DATABASE_URL;
    expect(hasDatabase()).toBe(false);
    expect(await pingDb()).toBe(false);
  });
});

describe("runScheduledJobs", () => {
  it("completes a pass with nothing to do", async () => {
    delete process.env.DATABASE_URL;
    const result = await runScheduledJobs(logger.child({ test: true }));
    expect(result).toEqual({ db: false, outboxSent: 0, remindersSent: 0, ordersExpired: 0 });
  });
});
