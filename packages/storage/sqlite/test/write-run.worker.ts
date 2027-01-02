// Writes one run from its own thread and connection, racing with the other writers of concurrent-write.test.ts.
// Node runs this file by stripping its types, so it only uses erasable syntax.
import { registerHooks } from "node:module";
import { parentPort, workerData } from "node:worker_threads";
import type { Run } from "@atium/core";
import { FakeLogger, unwrap } from "@atium/core/testing";
import Database from "better-sqlite3";

/** What the test passes to each writer. */
export interface WriteRequest {
  readonly rootDir: string;
  readonly run: Run;
  readonly writers: number;
  /** How many writers have the storage open. */
  readonly opened: Int32Array<SharedArrayBuffer>;
  /** How many writers found their id free, or ended without finding it. */
  readonly checked: Int32Array<SharedArrayBuffer>;
}

if (parentPort === null) {
  throw new Error("write-run.worker.ts must run as a worker thread.");
}
const port = parentPort;
// `workerData` is untyped; concurrent-write.test.ts builds it as a `WriteRequest`.
const { rootDir, run, writers, opened, checked } = workerData as WriteRequest;

function arrive(counter: Int32Array<SharedArrayBuffer>): void {
  Atomics.add(counter, 0, 1);
  Atomics.notify(counter, 0);
}

function waitForEveryWriter(counter: Int32Array<SharedArrayBuffer>): void {
  for (let seen = Atomics.load(counter, 0); seen < writers; seen = Atomics.load(counter, 0)) {
    Atomics.wait(counter, 0, seen);
  }
}

const original = { ...Database.prototype };

/** Whether a connection, this writer's included, holds the write lock. */
function isWriteLocked(file: string): boolean {
  const probe = new Database(file, { timeout: 0 });
  try {
    probe.exec("BEGIN IMMEDIATE; ROLLBACK");
    return false;
  } catch (error) {
    if (error instanceof Database.SqliteError && error.code === "SQLITE_BUSY") {
      return true;
    }
    throw error;
  } finally {
    probe.close();
  }
}

const progress = { foundIdFree: false };

/**
 * Runs once `writeRun` has found the id free and before it stores anything.
 * With the write lock taken first, no other writer can be here. Without it,
 * waiting for them makes the race certain: at least two read before the first
 * commit, and only one of those can store its run.
 */
function beforeFirstInsert(file: string): void {
  progress.foundIdFree = true;
  // Before probing: a writer that finds the lock taken goes on without waiting.
  arrive(checked);
  if (!isWriteLocked(file)) {
    waitForEveryWriter(checked);
  }
}

Object.assign(Database.prototype, {
  prepare(this: Database.Database, source: string): unknown {
    const statement: Database.Statement = original.prepare.call(this, source);
    if (source.startsWith('insert into "runs"')) {
      const insert = statement.run.bind(statement);
      statement.run = (...params) => {
        beforeFirstInsert(this.name);
        return insert(...params);
      };
    }
    return statement;
  },
});

// The sources import each other as `.js`, which only exists once built.
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(
      specifier.startsWith(".") && context.parentURL?.endsWith(".ts") === true
        ? specifier.replace(/\.js$/, ".ts")
        : specifier,
      context,
    ),
});
const { openSqliteStorage } = await import("../src/sqlite-storage.js");

const storage = unwrap(await openSqliteStorage({ rootDir, logger: new FakeLogger() }));
arrive(opened);
waitForEveryWriter(opened);
const written = await storage.writeRun(run);
if (!progress.foundIdFree) {
  arrive(checked);
}
await storage.close();
if (written.ok && !progress.foundIdFree) {
  throw new Error("writeRun stored the run without the insert that this worker waits for.");
}
port.postMessage(written.ok ? "ok" : written.error.code);
