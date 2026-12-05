#!/usr/bin/env bun
import { spawnSync } from "node:child_process";

// Fast, zero-browser gate. Run `bun run test:e2e` separately for headless Playwright coverage.
const steps = [
  ["bun", ["run", "lint"]],
  ["bun", ["run", "test"]],
  ["bun", ["run", "build"]],
  ["bunx", ["--bun", "store-publish", "lint"]],
  ["bunx", ["--bun", "store-publish", "readme", "--check"]],
  ["bunx", ["--bun", "store-publish", "version"]],
];

for (const [cmd, args] of steps) {
  console.log(`\n▶ ${cmd} ${args.join(" ")}`);
  const result = spawnSync(cmd, args, { stdio: "inherit" });
  if (result.status !== 0) {
    console.error(`✘ failed: ${cmd} ${args.join(" ")}`);
    process.exit(result.status ?? 1);
  }
}

console.log("\n✓ verify complete");
