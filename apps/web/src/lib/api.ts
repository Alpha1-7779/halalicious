// Server-side API client. Keep the service token on the server.
import {
  CatalogResponse,
  ListLocationsResponse,
  LocationDetail,
  SlotsResponse,
  SpecialsResponse,
  type IsoDate,
  type LocationId,
} from "@halalicious/contracts";

const baseUrl = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000";

class ApiError extends Error {
  constructor(readonly status: number) {
    super(`Storefront API returned HTTP ${status}`);
  }
}

async function apiGet<T>(path: string, schema: { parse(data: unknown): T }): Promise<T> {
  const res = await fetch(`${baseUrl}/api/v1${path}`, {
    headers: { "x-service-token": process.env.API_SERVICE_TOKEN ?? "" },
    cache: "no-store",
    signal: AbortSignal.timeout(3000),
  });
  if (!res.ok) throw new ApiError(res.status);
  return schema.parse(await res.json());
}

async function findAtLocation<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export async function getLocations() {
  return (await apiGet("/locations", ListLocationsResponse)).locations;
}

export function getLocation(id: LocationId) {
  return findAtLocation(apiGet(`/locations/${encodeURIComponent(id)}`, LocationDetail));
}

export async function getPickupSlots(id: LocationId, date: IsoDate) {
  const result = await findAtLocation(
    apiGet(`/locations/${encodeURIComponent(id)}/slots?${new URLSearchParams({ date })}`, SlotsResponse),
  );
  return result?.slots ?? [];
}

export async function getCatalog(id: LocationId) {
  const result = await findAtLocation(
    apiGet(`/catalog?${new URLSearchParams({ locationId: id })}`, CatalogResponse),
  );
  return result?.categories ?? null;
}

export async function getSpecials(id: LocationId) {
  const result = await findAtLocation(
    apiGet(`/specials?${new URLSearchParams({ locationId: id })}`, SpecialsResponse),
  );
  return result?.products ?? [];
}
