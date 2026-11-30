import { defineConfig } from "tsup";

// Workspace packages (@halalicious/*) ship as TypeScript source, so they are
// bundled in. npm packages stay external and are installed by `pnpm deploy`.
export default defineConfig({
  entry: ["src/server.ts", "src/migrate.ts", "src/seed.ts"],
  format: ["esm"],
  platform: "node",
  target: "node22",
  sourcemap: true,
  clean: true,
  noExternal: [/^@halalicious\//],
});
