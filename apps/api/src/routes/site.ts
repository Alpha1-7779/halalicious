import type { SiteResponse } from "@halalicious/contracts";
import { Hono } from "hono";
import type { ApiServices } from "./services";

/** Storefront-wide data: seasonal sale, announcement, contact numbers. */
export function siteRoutes(services: ApiServices) {
  const r = new Hono();
  r.get("/site", async (c) => c.json<SiteResponse>(await services.getSiteInfo()));
  return r;
}
