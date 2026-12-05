import path from "node:path";
import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";

// `next build` and `next dev` run from apps/web; the monorepo root is two levels up.
const repoRoot = path.resolve(process.cwd(), "../..");

// Local dev: read the single root .env (apps/web has none). In production there is
// no .env file and Render's environment variables are used as-is.
loadEnvConfig(repoRoot, process.env.NODE_ENV !== "production", undefined, true);

const nextConfig: NextConfig = {
  // Self-contained server in .next/standalone for the Docker image.
  output: "standalone",
  // Monorepo root, so the server lands at .next/standalone/apps/web/server.js.
  outputFileTracingRoot: repoRoot,
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@halalicious/contracts"],
  poweredByHeader: false,
  // Never serve source maps to the browser. Server-side maps stay in the image for error traces.
  productionBrowserSourceMaps: false,
};

export default nextConfig;
