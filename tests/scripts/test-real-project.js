#!/usr/bin/env node
"use strict";

/**
 * test-real-project.js - Standalone E2E runner for rakitin V3.
 *
 * Executes the exact shared scenario array from `tests/helpers/e2e-scenarios.js`
 * (same assertions as `npm run test:e2e`) using the real CLI in throwaway
 * sandboxes under os.tmpdir(); every scenario cleans its sandbox in `finally`.
 * Prints a per-scenario PASS/FAIL summary and exits non-zero on any failure.
 */

const { SCENARIOS } = require("../helpers/e2e-scenarios");

const COLORS = {
  reset: "\x1b[0m",
  green: "\x1b[32m",
  red: "\x1b[31m",
  cyan: "\x1b[36m",
  dim: "\x1b[2m",
};

async function main() {
  console.log(
    `${COLORS.cyan}rakitin E2E scenario suite${COLORS.reset} ${COLORS.dim}(${SCENARIOS.length} skenario)${COLORS.reset}\n`
  );
  const results = [];
  for (const scenario of SCENARIOS) {
    const started = Date.now();
    try {
      await scenario.run();
      const ms = Date.now() - started;
      results.push({ id: scenario.id, ok: true, ms });
      console.log(
        `${COLORS.green}PASS${COLORS.reset} ${scenario.id.padEnd(22)} ${scenario.name} ${COLORS.dim}(${ms}ms)${COLORS.reset}`
      );
    } catch (error) {
      const ms = Date.now() - started;
      results.push({ id: scenario.id, ok: false, ms, error });
      console.log(
        `${COLORS.red}FAIL${COLORS.reset} ${scenario.id.padEnd(22)} ${scenario.name} ${COLORS.dim}(${ms}ms)${COLORS.reset}`
      );
      const stack = error && error.stack ? error.stack : String(error);
      console.log(`     ${COLORS.red}${stack.split("\n").slice(0, 8).join("\n     ")}${COLORS.reset}`);
    }
  }

  const passed = results.filter((result) => result.ok).length;
  const failed = results.length - passed;
  console.log(`\n${passed}/${results.length} skenario lulus`);
  if (failed > 0) {
    console.log(`${COLORS.red}${failed} skenario gagal${COLORS.reset}`);
    process.exit(1);
  }
  console.log(`${COLORS.green}semua skenario lulus${COLORS.reset}`);
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});
