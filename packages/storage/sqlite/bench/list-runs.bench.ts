import { test } from "vitest";
import { nextRun, openBenchStorage, syntheticRun, writeOrThrow } from "./synthetic.js";

// Reading whole runs, for the two suite sizes of 05-performance.md. Neither has
// a budget (15-storage.md §23.6).
test.for([
  { runs: 30, tests: 1000 },
  { runs: 10, tests: 5000 },
])("listRuns, $runs runs of $tests tests", async ({ runs, tests }, { bench }) => {
  const { storage, dispose } = await openBenchStorage();
  try {
    const template = syntheticRun(tests);
    for (let index = 0; index < runs; index += 1) {
      await writeOrThrow(storage, nextRun(template));
    }

    await bench(`${String(runs)} runs of ${String(tests)} tests`, async () => {
      const listed = await storage.listRuns({ limit: runs });
      if (!listed.ok) {
        throw listed.error;
      }
      // Each call takes hundreds of milliseconds: the default 64 iterations would take minutes on a loaded machine.
    }).run({ iterations: 10, warmupIterations: 2 });
  } finally {
    await dispose();
  }
});
