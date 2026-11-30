import { CatalogQuery, type CatalogResponse, type SpecialsResponse } from "@halalicious/contracts";
import { Hono } from "hono";
import { validationError } from "./http";
import type { ApiServices } from "./services";

export function catalogRoutes(services: ApiServices) {
  const r = new Hono();

  r.get("/catalog", async (c) => {
    const query = CatalogQuery.safeParse(c.req.query());
    if (!query.success) return validationError(c, query.error);
    const { locationId } = query.data;
    return c.json<CatalogResponse>({ locationId, categories: await services.getCatalog(locationId) });
  });

  r.get("/specials", async (c) => {
    const query = CatalogQuery.safeParse(c.req.query());
    if (!query.success) return validationError(c, query.error);
    const { locationId } = query.data;
    return c.json<SpecialsResponse>({ locationId, products: await services.getSpecials(locationId) });
  });

  return r;
}
