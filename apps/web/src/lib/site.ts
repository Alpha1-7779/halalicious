// Which deployment this is. Only "production" may be indexed by search engines;
// test sites (hal.tst.wedigitiz.com) and local development are always noindex.
// Read at request time, so the same Docker image works for every environment.

export type SiteEnv = "production" | "test" | "development";

export function siteEnv(): SiteEnv {
  const value = process.env.SITE_ENV?.trim().toLowerCase();
  return value === "production" || value === "test" ? value : "development";
}

export function isIndexable(): boolean {
  return siteEnv() === "production";
}
