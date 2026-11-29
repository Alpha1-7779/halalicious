// Background worker.
//   WORKER_MODE=loop (default): runs a pass every WORKER_INTERVAL_SECONDS until stopped.
//   WORKER_MODE=once: runs one pass and exits (Render cron job, Cloud Run Job).

import { closeDb, logger, runScheduledJobs } from "@halalicious/core";
import { intervalMs as parseIntervalMs } from "./interval";

const mode = process.env.WORKER_MODE === "once" ? "once" : "loop";
const intervalMs = parseIntervalMs(process.env.WORKER_INTERVAL_SECONDS);
const log = logger.child({ mode });

let stopping = false;
let timer: NodeJS.Timeout | undefined;

async function pass() {
  try {
    await runScheduledJobs(log);
  } catch (err) {
    log.error({ err }, "scheduled jobs pass failed");
  }
}

async function stop(signal: string) {
  if (stopping) return;
  stopping = true;
  log.info({ signal }, "worker stopping");
  if (timer) clearTimeout(timer);
  await closeDb();
  process.exit(0);
}

process.on("SIGTERM", () => void stop("SIGTERM"));
process.on("SIGINT", () => void stop("SIGINT"));

if (mode === "once") {
  await pass();
  await closeDb();
} else {
  log.info({ intervalSeconds: intervalMs / 1000 }, "worker started");
  const loop = async () => {
    await pass();
    if (!stopping) timer = setTimeout(loop, intervalMs);
  };
  await loop();
}
