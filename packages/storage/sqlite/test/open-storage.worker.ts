// Opens the storage in its own thread, pausing where concurrent-open.test.ts asks.
// Node runs this file by stripping its types, so it only uses erasable syntax.
import { registerHooks } from "node:module";
import { parentPort, workerData } from "node:worker_threads";
import { FakeLogger } from "@atium/core/testing";
import Database from "better-sqlite3";

/** Where an opening can pause, each at most once: a retry does not pause again. */
export type PausePoint = "before WAL" | "after the first WAL attempt" | "before BEGIN";

/** What the test passes to the worker. */
export interface OpenRequest {
  readonly rootDir: string;
  readonly pauseAt: readonly PausePoint[];
  /** Holds how many times the test has resumed the worker. */
  readonly resumes: Int32Array<SharedArrayBuffer>;
}

if (parentPort === null) {
  throw new Error("open-storage.worker.ts must run as a worker thread.");
}
const port = parentPort;
// `workerData` is untyped; concurrent-open.test.ts builds it as an `OpenRequest`.
const { rootDir, pauseAt, resumes } = workerData as OpenRequest;
const pending = new Set(pauseAt);
let pauses = 0;

function pause(point: PausePoint): void {
  if (pending.delete(point)) {
    port.postMessage(point);
    // Returns at once if the test already resumed this pause.
    Atomics.wait(resumes, 0, pauses);
    pauses += 1;
  }
}

const original = { ...Database.prototype };
Object.assign(Database.prototype, {
  pragma(this: Database.Database, source: string, options?: Database.PragmaOptions): unknown {
    if (!source.startsWith("journal_mode")) {
      return original.pragma.call(this, source, options);
    }
    pause("before WAL");
    try {
      return original.pragma.call(this, source, options);
    } finally {
      pause("after the first WAL attempt");
    }
  },
  prepare(this: Database.Database, source: string): unknown {
    // Drizzle has already read which migrations are applied when it begins its transaction.
    if (source === "BEGIN") {
      pause("before BEGIN");
    }
    return original.prepare.call(this, source);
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

const opened = await openSqliteStorage({ rootDir, logger: new FakeLogger() });
if (opened.ok) {
  await opened.value.close();
}
port.postMessage(opened.ok ? "ok" : opened.error.code);
