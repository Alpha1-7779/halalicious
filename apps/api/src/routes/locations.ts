import {
  LocationParams,
  SlotsQuery,
  type ListLocationsResponse,
  type LocationDetail,
  type PickupDaysResponse,
  type SlotsResponse,
} from "@halalicious/contracts";
import { Hono } from "hono";
import { validationError } from "./http";
import type { ApiServices } from "./services";

export function locationRoutes(services: ApiServices) {
  const r = new Hono();

  r.get("/locations", async (c) => c.json<ListLocationsResponse>({ locations: await services.listLocations() }));

  r.get("/locations/:id", async (c) => {
    const params = LocationParams.safeParse(c.req.param());
    if (!params.success) return validationError(c, params.error);
    return c.json<LocationDetail>(await services.getLocation(params.data.id));
  });

  r.get("/locations/:id/pickup-days", async (c) => {
    const params = LocationParams.safeParse(c.req.param());
    if (!params.success) return validationError(c, params.error);
    const days = await services.getPickupDays(params.data.id);
    return c.json<PickupDaysResponse>({ locationId: params.data.id, days });
  });

  r.get("/locations/:id/slots", async (c) => {
    const params = LocationParams.safeParse(c.req.param());
    if (!params.success) return validationError(c, params.error);
    const query = SlotsQuery.safeParse(c.req.query());
    if (!query.success) return validationError(c, query.error);
    const slots = await services.getLocationSlots(params.data.id, query.data.date);
    return c.json<SlotsResponse>({ locationId: params.data.id, date: query.data.date, slots });
  });

  return r;
}
