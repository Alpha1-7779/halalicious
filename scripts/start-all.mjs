// Process supervisor for the all-in-one image.
// Starts api, worker and web; if any one exits, stops the others so the
// platform (Render, Railway, Cloud Run, Docker) restarts the container.

import { spawn, spawnSync } from "node:child_process";
import path from "node:path";

const env = process.env;
const root = env.APP_ROOT ?? "/app";
const apiPort = env.API_PORT ?? "4000";

const services = [
  {
    name: "api",
    cwd: path.join(root, "api"),
    args: ["--enable-source-maps", "dist/server.js"],
    env: { PORT: apiPort, HOST: "127.0.0.1" },
  },
  {
    name: "worker",
    cwd: path.join(root, "worker"),
    args: ["--enable-source-maps", "dist/worker.js"],
    env: { WORKER_MODE: env.WORKER_MODE ?? "loop" },
  },
  {
    name: "web",
    cwd: path.join(root, "web"),
    args: ["apps/web/server.js"],
    env: {
      PORT: env.PORT ?? "3000",
      HOSTNAME: "0.0.0.0",
      API_INTERNAL_URL: env.API_INTERNAL_URL ?? `http://127.0.0.1:${apiPort}`,
    },
  },
];

const log = (msg) => console.log(`[start-all] ${msg}`);

// 1. Optional: run database migrations before anything starts.
if (env.RUN_MIGRATIONS === "true") {
  log("running migrations");
  const result = spawnSync("node", ["dist/migrate.js"], {
    cwd: path.join(root, "api"),
    stdio: "inherit",
    env,
  });
  if (result.status !== 0) {
    log(`migrations failed (exit ${result.status})`);
    process.exit(result.status ?? 1);
  }
}

// 2. Start every service.
const children = new Map();
let shuttingDown = false;

for (const svc of services) {
  const child = spawn("node", svc.args, {
    cwd: svc.cwd,
    stdio: "inherit",
    env: { ...env, ...svc.env, SERVICE_NAME: svc.name },
  });
  children.set(svc.name, child);
  log(`started ${svc.name} (pid ${child.pid})`);

  child.on("exit", (code, signal) => {
    children.delete(svc.name);
    if (!shuttingDown) {
      log(`${svc.name} exited (code ${code}, signal ${signal}); stopping the rest`);
      // Any unexpected exit is a failure, so the platform restarts the container.
      shutdown(code && code !== 0 ? code : 1);
    } else if (children.size === 0) {
      process.exit(exitCode);
    }
  });
}

// 3. Graceful shutdown: forward the signal, force-kill after 10 seconds.
let exitCode = 0;
function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  exitCode = code;
  for (const child of children.values()) child.kill("SIGTERM");
  setTimeout(() => {
    for (const child of children.values()) child.kill("SIGKILL");
    process.exit(exitCode);
  }, 10_000).unref();
  if (children.size === 0) process.exit(exitCode);
}

process.on("SIGTERM", () => shutdown(0));
process.on("SIGINT", () => shutdown(0));
