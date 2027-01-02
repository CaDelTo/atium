import type { Storage } from "@atium/core";
import { afterAll, beforeAll, test } from "vitest";
import { nextRun, openBenchStorage, syntheticRun, writeOrThrow } from "./synthetic.js";

// Writing a run of 1,000 tests takes less than 1 s (task v0-16-storage-sqlite).
// The 5,000-test suite is the other size of 05-performance.md; it has no budget.
const BUDGET_MS = 1000;

let storage: Storage;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ storage, dispose } = await openBenchStorage());
});

afterAll(async () => {
  await dispose();
});

test("writeRun, 1,000 tests", async ({ bench }) => {
  const template = syntheticRun(1000);

  const result = await bench("one run of 1,000 tests", async () => {
    await writeOrThrow(storage, nextRun(template));
  }).run();

  if (result.latency.mean >= BUDGET_MS) {
    throw new Error(
      `Writing a run of 1,000 tests took ${result.latency.mean.toFixed(0)} ms on average; the budget is ${String(BUDGET_MS)} ms.`,
    );
  }
});

test("writeRun, 5,000 tests", async ({ bench }) => {
  const template = syntheticRun(5000);

  await bench("one run of 5,000 tests", async () => {
    await writeOrThrow(storage, nextRun(template));
  }).run();
});
