import { describe, expect, it, vi } from "vitest";
import { runSeedCli, type SeedCliDeps } from "./cli";
import type { SeedData } from "./data";
import type { SeedCounts, SeedDb } from "./seed";

const counts: SeedCounts = {
  categories: 9,
  optionGroups: 4,
  products: 66,
  productOptionGroups: 1,
  locations: 7,
  pickupRules: 7,
  closedDates: 0,
  locationProducts: 462,
  pickupWindows: 26,
  settings: 2,
};

function deps(overrides: Partial<SeedCliDeps> = {}) {
  const d = {
    argv: [],
    env: { DATABASE_URL: "postgres://user:pass@localhost:5432/db" },
    log: { info: vi.fn(), error: vi.fn() },
    load: vi.fn(() => ({}) as SeedData),
    connect: vi.fn(() => ({}) as SeedDb),
    seed: vi.fn(async () => counts),
    close: vi.fn(async () => {}),
    ...overrides,
  } satisfies SeedCliDeps;
  return d;
}

describe("seed command", () => {
  it("refuses in production without --force and never connects", async () => {
    const d = deps({ env: { SITE_ENV: "production", DATABASE_URL: "postgres://x@localhost/db" } });
    expect(await runSeedCli(d)).toBe(1);
    expect(d.connect).not.toHaveBeenCalled();
    expect(d.seed).not.toHaveBeenCalled();
    expect(d.log.error).toHaveBeenCalledWith(expect.stringContaining("--force"));
  });

  it("treats SITE_ENV case-insensitively", async () => {
    const d = deps({ env: { SITE_ENV: " Production ", DATABASE_URL: "postgres://x@localhost/db" } });
    expect(await runSeedCli(d)).toBe(1);
    expect(d.seed).not.toHaveBeenCalled();
  });

  it("runs in production with --force", async () => {
    const d = deps({ argv: ["--force"], env: { SITE_ENV: "production", DATABASE_URL: "postgres://x@localhost/db" } });
    expect(await runSeedCli(d)).toBe(0);
    expect(d.seed).toHaveBeenCalledOnce();
  });

  it.each(["test", "development", undefined])("runs when SITE_ENV is %s", async (siteEnv) => {
    const d = deps({ env: { SITE_ENV: siteEnv, DATABASE_URL: "postgres://x@localhost/db" } });
    expect(await runSeedCli(d)).toBe(0);
    expect(d.log.info).toHaveBeenCalledWith(expect.objectContaining({ counts }), "seed complete");
  });

  it("fails without DATABASE_URL and never connects", async () => {
    const d = deps({ env: {} });
    expect(await runSeedCli(d)).toBe(1);
    expect(d.connect).not.toHaveBeenCalled();
  });

  it("fails on invalid seed data before connecting", async () => {
    const d = deps({ load: vi.fn(() => { throw new Error("Invalid seed data"); }) });
    expect(await runSeedCli(d)).toBe(1);
    expect(d.connect).not.toHaveBeenCalled();
  });

  it("returns 1 when seeding throws and still closes the pool", async () => {
    const d = deps({ seed: vi.fn(async () => { throw new Error("boom"); }) });
    expect(await runSeedCli(d)).toBe(1);
    expect(d.close).toHaveBeenCalledOnce();
  });
});
