// Server-side client for the api. Never import this from a client component:
// it reads the service token from the environment.

import { MetaResponse } from "@halalicious/contracts";

const baseUrl = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000";

async function apiGet(path: string): Promise<unknown> {
  const res = await fetch(`${baseUrl}${path}`, {
    headers: { "x-service-token": process.env.API_SERVICE_TOKEN ?? "" },
    cache: "no-store",
    signal: AbortSignal.timeout(3000),
  });
  if (!res.ok) throw new Error(`api ${path} returned ${res.status}`);
  return res.json();
}

/** Api version and time, or null if the api is unreachable. */
export async function getApiMeta(): Promise<MetaResponse | null> {
  try {
    return MetaResponse.parse(await apiGet("/api/v1/meta"));
  } catch {
    return null;
  }
}
