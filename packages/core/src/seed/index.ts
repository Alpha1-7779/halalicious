// Seed entry for bundlers (apps/api builds dist/seed.js from it). Kept out of the main
// `@halalicious/core` entry so the api and worker don't load seed code at runtime.

export { runSeedCli, type SeedCliDeps } from "./cli";
export { loadSeedData, type SeedData } from "./data";
export { SeedRefusedError } from "./guard";
export { seedDatabase, type SeedCounts } from "./seed";
