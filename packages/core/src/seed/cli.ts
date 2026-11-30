import type { Logger } from "../logger";
import type { SeedData } from "./data";
import { assertSeedAllowed, SeedRefusedError } from "./guard";
import type { SeedCounts, SeedDb } from "./seed";

export interface SeedCliDeps {
  argv: string[];
  env: NodeJS.ProcessEnv;
  log: Pick<Logger, "info" | "error">;
  load: () => SeedData;
  connect: () => SeedDb;
  seed: (db: SeedDb, data: SeedData) => Promise<SeedCounts>;
  close: () => Promise<void>;
}

/**
 * `pnpm --filter @halalicious/core seed [--force]`. Returns the process exit code.
 * The production guard and data validation run before any connection is opened,
 * so a refused or invalid run writes nothing.
 */
export async function runSeedCli(deps: SeedCliDeps): Promise<number> {
  const force = deps.argv.includes("--force");
  try {
    assertSeedAllowed({ siteEnv: deps.env.SITE_ENV, force });
    const data = deps.load();
    if (!deps.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
    const counts = await deps.seed(deps.connect(), data);
    deps.log.info({ counts, force }, "seed complete");
    return 0;
  } catch (err) {
    if (err instanceof SeedRefusedError) deps.log.error(err.message);
    else deps.log.error({ err }, "seed failed");
    return 1;
  } finally {
    await deps.close();
  }
}
