import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RunIdSchema } from "@atium/core";
import type { Run, Storage } from "@atium/core";
import { aRun, aTestResult, FakeLogger } from "@atium/core/testing";
import type { TestResultBuilder } from "@atium/core/testing";
import { openSqliteStorage } from "../src/index.js";

// Synthetic suites shared by the benchmarks of this package.

const FILES = 50;

let written = 0;

/** A storage on a new temporary directory, and the function that closes and deletes it. */
export async function openBenchStorage(): Promise<{
  readonly storage: Storage;
  readonly dispose: () => Promise<void>;
}> {
  const root = await mkdtemp(join(tmpdir(), "atium-sqlite-bench-"));
  const opened = await openSqliteStorage({ rootDir: root, logger: new FakeLogger() });
  if (!opened.ok) {
    throw opened.error;
  }
  const storage = opened.value;
  return {
    storage,
    dispose: async () => {
      await storage.close();
      await rm(root, { recursive: true, force: true });
    },
  };
}

/** The i-th test of a synthetic suite: 90 % pass, 7 % are flaky and 3 % fail every retry. */
function syntheticResult(index: number): TestResultBuilder {
  const result = aTestResult(`test ${String(index)}`).inFile(
    `tests/area-${String(index % FILES)}.spec.ts`,
  );
  const bucket = index % 100;
  if (bucket < 3) {
    return result.failedAllAttempts(3);
  }
  return bucket < 10 ? result.failedThenPassed() : result.passed();
}

/** A run of a synthetic suite with `tests` tests. */
export function syntheticRun(tests: number): Run {
  return Array.from({ length: tests }, (_, index) => syntheticResult(index))
    .reduce((builder, result) => builder.withResult(result), aRun().withSeed(1))
    .build();
}

/** `template` with a new id, since a stored run is never replaced. Only the id is parsed, so the measure is the write. */
export function nextRun(template: Run): Run {
  written += 1;
  const id = `0199a1b2-0000-7000-8000-${written.toString(16).padStart(12, "0")}`;
  return { ...template, id: RunIdSchema.parse(id) };
}

/** Writes `run`, or throws the error of the storage. */
export async function writeOrThrow(storage: Storage, run: Run): Promise<void> {
  const result = await storage.writeRun(run);
  if (!result.ok) {
    throw result.error;
  }
}
