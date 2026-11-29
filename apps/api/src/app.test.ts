import { describe, expect, it } from "vitest";
import { createApp } from "./app";

describe("api", () => {
  const app = createApp({ serviceToken: "secret-token", version: "test" });

  it("GET /health returns ok without a token", async () => {
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", service: "api" });
  });

  it("GET /api/v1/meta rejects a missing token", async () => {
    const res = await app.request("/api/v1/meta");
    expect(res.status).toBe(401);
  });

  it("GET /api/v1/meta rejects a wrong token", async () => {
    const res = await app.request("/api/v1/meta", { headers: { "x-service-token": "nope" } });
    expect(res.status).toBe(401);
  });

  it("GET /api/v1/meta works with the right token", async () => {
    const res = await app.request("/api/v1/meta", { headers: { "x-service-token": "secret-token" } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { version: string; timezone: string };
    expect(body.version).toBe("test");
    expect(body.timezone).toBe("America/Phoenix");
  });

  it("GET /ready returns 503 when there is no database", async () => {
    const saved = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    const res = await app.request("/ready");
    expect(res.status).toBe(503);
    if (saved !== undefined) process.env.DATABASE_URL = saved;
  });

  it("unknown routes return a JSON 404", async () => {
    const res = await app.request("/nope");
    expect(res.status).toBe(404);
  });
});
