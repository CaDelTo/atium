import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Worker } from "node:worker_threads";
import { FakeLogger, HEAVY_TEST_TIMEOUT_MS } from "@atium/core/testing";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SQLITE_DATABASE_PATH } from "../src/defaults.js";
import { openSqliteStorage } from "../src/sqlite-storage.js";
import type { OpenRequest, PausePoint } from "./open-storage.worker.js";

let root = "";
let workers: Worker[] = [];
let connections: Database.Database[] = [];

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "atium-sqlite-open-"));
});

afterEach(async () => {
  // Windows cannot delete a database that is still open.
  await Promise.all(workers.map((worker) => worker.terminate()));
  for (const connection of connections) {
    connection.close();
  }
  workers = [];
  connections = [];
  await rm(root, { recursive: true, force: true });
});

/** A plain connection to the database, outside the storage. */
function connect(): Database.Database {
  const connection = new Database(join(root, SQLITE_DATABASE_PATH));
  connections.push(connection);
  return connection;
}

/** The next pause point the worker reaches or, once it ends, "ok" or its error code. */
function nextMessage(worker: Worker): Promise<unknown> {
  return new Promise((resolve, reject) => {
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", (code) => {
      reject(new Error(`The worker exited with code ${String(code)} before its next message.`));
    });
  });
}

/** Calls `openSqliteStorage` in another thread, which stops at each point of `pauseAt`. */
function startOpening(pauseAt: readonly PausePoint[]) {
  const resumes = new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT));
  const request: OpenRequest = { rootDir: root, pauseAt, resumes };
  const worker = new Worker(new URL("./open-storage.worker.ts", import.meta.url), {
    workerData: request,
  });
  workers.push(worker);
  return {
    firstMessage: nextMessage(worker),
    resume(): Promise<unknown> {
      const next = nextMessage(worker);
      Atomics.add(resumes, 0, 1);
      Atomics.notify(resumes, 0);
      return next;
    },
  };
}

// Only bounds a hang: starting a thread can be slow on a busy machine.
describe("openSqliteStorage from several connections", { timeout: HEAVY_TEST_TIMEOUT_MS }, () => {
  it("AC-1: opens a new database from two connections that both found it without migrations", async () => {
    const first = startOpening(["before WAL", "before BEGIN"]);
    const second = startOpening(["before WAL", "before BEGIN"]);
    expect(await Promise.all([first.firstMessage, second.firstMessage])).toEqual([
      "before WAL",
      "before WAL",
    ]);
    // One at a time, so that they only race for the migration.
    expect(await first.resume()).toBe("before BEGIN");
    expect(await second.resume()).toBe("before BEGIN");

    const outcomes = await Promise.all([first.resume(), second.resume()]);

    expect(outcomes).toEqual(["ok", "ok"]);
  });

  it("AC-1: opens a new database while another connection holds its write lock", async () => {
    const opening = startOpening(["before WAL", "after the first WAL attempt"]);
    expect(await opening.firstMessage).toBe("before WAL");
    const holder = connect();
    holder.exec("BEGIN IMMEDIATE");
    expect(await opening.resume()).toBe("after the first WAL attempt");
    holder.exec("COMMIT");

    const outcome = await opening.resume();

    expect(outcome).toBe("ok");
  });

  it("AC-3: returns STORAGE_UNAVAILABLE when a migration fails for another reason", async () => {
    await mkdir(dirname(join(root, SQLITE_DATABASE_PATH)));
    connect().exec("CREATE TABLE runs (owner TEXT)");

    const opened = await openSqliteStorage({ rootDir: root, logger: new FakeLogger() });

    expect(opened.ok ? "ok" : opened.error.code).toBe("STORAGE_UNAVAILABLE");
  });
});
