import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { loadSeedData } from "@halalicious/core/seed";
import { afterAll, describe, expect, it } from "vitest";

const script = path.resolve(import.meta.dirname, "../../../scripts/copy-seed-data.mjs");
const dir = mkdtempSync(path.join(tmpdir(), "halal-seed-"));
const target = path.join(dir, "seed");

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("seed data bundled with the api build", () => {
  it("copies the seed files and the bundled seed command can load them", () => {
    execFileSync(process.execPath, [script, target]);
    expect(existsSync(path.join(target, "catalog.json"))).toBe(true);
    expect(existsSync(path.join(target, "locations.json"))).toBe(true);

    const data = loadSeedData(target);
    expect(data.catalog.categories).toHaveLength(9);
    expect(data.catalog.products).toHaveLength(66);
    expect(data.locations.locations).toHaveLength(7);
  });

  it("fails loudly when the target is not given", () => {
    expect(() => execFileSync(process.execPath, [script], { stdio: "pipe" })).toThrow();
  });
});
