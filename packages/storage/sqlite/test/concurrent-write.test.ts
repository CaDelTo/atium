import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import type { Run, Storage } from "@atium/core";
import { aTestResult, FakeLogger, HEAVY_TEST_TIMEOUT_MS, unwrap } from "@atium/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runAt } from "../src/runs.test-support.js";
import { openSqliteStorage } from "../src/sqlite-storage.js";
import type { WriteRequest } from "./write-run.worker.js";

let root = "";
let storage: Storage | undefined;
let workers: Worker[] = [];

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "atium-sqlite-write-"));
});

afterEach(async () => {
  // Windows cannot delete a database that is still open.
  await Promise.all(workers.map((worker) => worker.terminate()));
  await storage?.close();
  workers = [];
  storage = undefined;
  await rm(root, { recursive: true, force: true });
});

/** Creates the database, so that the writers do not race for its migration. */
async function createDatabase(): Promise<Storage> {
  storage = unwrap(await openSqliteStorage({ rootDir: root, logger: new FakeLogger() }));
  return storage;
}

/** "ok" or the error code of the write, once the worker has ended. */
function outcomeOf(worker: Worker): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let outcome: unknown;
    worker.once("message", (message) => {
      outcome = message;
    });
    worker.once("error", reject);
    worker.once("exit", (code) => {
      if (outcome === undefined) {
        reject(new Error(`The worker exited with code ${String(code)} without an outcome.`));
      } else {
        resolve(outcome);
      }
    });
  });
}

function counter(): Int32Array<SharedArrayBuffer> {
  return new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT));
}

/** Writes each run from its own thread and connection, all at once. */
function writeAtOnce(runs: readonly Run[]): Promise<unknown[]> {
  const shared = { rootDir: root, writers: runs.length, opened: counter(), checked: counter() };
  workers = runs.map((run) => {
    const request: WriteRequest = { ...shared, run };
    return new Worker(new URL("./write-run.worker.ts", import.meta.url), { workerData: request });
  });
  return Promise.all(workers.map(outcomeOf));
}

// Only bounds a hang: starting a thread can be slow on a busy machine.
describe("writeRun from several connections", { timeout: HEAVY_TEST_TIMEOUT_MS }, () => {
  it("AC-1: accepts one of several connections writing the same id and gives the others STORAGE_CONFLICT", async () => {
    const reader = await createDatabase();
    const candidates = [0, 1_000, 2_000, 3_000].map((offsetMs) =>
      runAt(1, offsetMs, aTestResult().passed()),
    );

    const outcomes = await writeAtOnce(candidates);

    expect(outcomes.filter((outcome) => outcome !== "ok")).toEqual([
      "STORAGE_CONFLICT",
      "STORAGE_CONFLICT",
      "STORAGE_CONFLICT",
    ]);
    const listed = unwrap(await reader.listRuns({ limit: candidates.length }));
    expect(listed).toEqual([candidates[outcomes.indexOf("ok")]]);
  });

  it("AC-2: stores every run that several connections write at the same time", async () => {
    const reader = await createDatabase();
    const newestFirst = [3_000, 2_000, 1_000, 0].map((offsetMs, index) =>
      runAt(index + 1, offsetMs, aTestResult().passed()),
    );

    const outcomes = await writeAtOnce(newestFirst);

    expect(outcomes).toEqual(["ok", "ok", "ok", "ok"]);
    const listed = unwrap(await reader.listRuns({ limit: newestFirst.length }));
    expect(listed).toEqual(newestFirst);
  });
});
