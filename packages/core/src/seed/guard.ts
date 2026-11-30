export class SeedRefusedError extends Error {
  constructor() {
    super("Refusing to seed: SITE_ENV=production. Pass --force if you really mean it.");
    this.name = "SeedRefusedError";
  }
}

/** The seed overwrites catalog and location data, so production needs an explicit --force. */
export function assertSeedAllowed({ siteEnv, force }: { siteEnv: string | undefined; force: boolean }): void {
  if (siteEnv?.trim().toLowerCase() === "production" && !force) throw new SeedRefusedError();
}
