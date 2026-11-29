import type { HealthResponse } from "@halalicious/contracts";

export const dynamic = "force-dynamic";

// Liveness for Render's health check. Does not call the api or database,
// so a slow dependency never restarts the web process.
export function GET() {
  return Response.json({ status: "ok", service: "web" } satisfies HealthResponse);
}
