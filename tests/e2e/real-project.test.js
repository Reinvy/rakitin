/**
 * tests/e2e/real-project.test.js - Jest wrapper around the shared E2E
 * scenario suite. Every scenario spawns the real CLI binary inside its own
 * throwaway sandbox under `global.tempDir` and cleans up in `finally`.
 */

global.__RAKITIN_REAL_CHILD_PROCESS__ = true;

const { SCENARIOS } = require("../helpers/e2e-scenarios");

jest.setTimeout(180000);

describe("rakitin V3 E2E (real CLI in temp projects)", () => {
  for (const scenario of SCENARIOS) {
    test(`${scenario.id}: ${scenario.name}`, async () => {
      await scenario.run();
    });
  }
});
