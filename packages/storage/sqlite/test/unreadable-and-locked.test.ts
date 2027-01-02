import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Storage } from "@atium/core";
import { aRun, aTestResult, FakeLogger, HEAVY_TEST_TIMEOUT_MS } from "@atium/core/testing";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SQLITE_DATABASE_PATH } from "../src/defaults.js";
import { runAt } from "../src/runs.test-support.js";
import { openSqliteStorage } from "../src/sqlite-storage.js";

/** Hint of a locked database (15-storage.md §23.6, "Base bloqueada"). */
const LOCK_HINT =
  "Another program is using the database. Wait for it to finish, or close it, and try again.";

let root = "";
let logger = new FakeLogger();
let connections: Database.Database[] = [];
let storages: Storage[] = [];

beforeEach(async () => {
  // The storage may resolve symlinks, and the temporary directory of macOS is one.
  root = await realpath(await mkdtemp(join(tmpdir(), "atium-sqlite-unreadable-")));
  await mkdir(dirname(join(root, SQLITE_DATABASE_PATH)));
  logger = new FakeLogger();
});

afterEach(async () => {
  vi.restoreAllMocks();
  // Windows cannot delete a database that is still open.
  for (const connection of connections) {
    connection.close();
  }
  await Promise.all(storages.map((storage) => storage.close()));
  connections = [];
  storages = [];
  await rm(root, { recursive: true, force: true });
});

/** A plain connection to the database, outside the storage. */
function connect(): Database.Database {
  const connection = new Database(join(root, SQLITE_DATABASE_PATH));
  connections.push(connection);
  return connection;
}

function open() {
  return openSqliteStorage({ rootDir: root, logger });
}

async function openStorage(): Promise<Storage> {
  const opened = await open();
  if (!opened.ok) {
    throw opened.error;
  }
  storages.push(opened.value);
  return opened.value;
}

/**
 * Makes the connections that the storage opens from now on give up on a real
 * lock soon. The wait blocks the thread, so the slow cases could not overlap.
 */
function shortenBusyTimeout(): void {
  const original = { ...Database.prototype };
  vi.spyOn(Database.prototype, "pragma").mockImplementation(function (
    this: Database.Database,
    source: string,
    options?: Database.PragmaOptions,
  ) {
    const result = original.pragma.call(this, source, options);
    original.pragma.call(this, "busy_timeout = 50");
    return result;
  });
}

describe("a locked database", () => {
  // If the shortened wait stops applying, the cases take up to two real busy timeouts.
  describe("held by another connection", { timeout: HEAVY_TEST_TIMEOUT_MS }, () => {
    it("AC-1: does not suggest deleting the file when another connection holds the write lock during writeRun", async () => {
      shortenBusyTimeout();
      const storage = await openStorage();
      connect().exec("BEGIN IMMEDIATE");

      const written = await storage.writeRun(aRun().build());

      expect(written.ok ? undefined : written.error).toMatchObject({
        code: "STORAGE_UNAVAILABLE",
        hint: LOCK_HINT,
        cause: { code: "SQLITE_BUSY" },
      });
    });

    it("AC-1: does not suggest deleting the file when another connection holds the write lock during the migration", async () => {
      const holder = connect();
      // Already in WAL, the opening gets as far as the migration.
      holder.pragma("journal_mode = WAL");
      holder.exec("BEGIN IMMEDIATE");
      shortenBusyTimeout();

      const opened = await open();

      expect(opened.ok ? undefined : opened.error).toMatchObject({
        code: "STORAGE_UNAVAILABLE",
        hint: LOCK_HINT,
        // Drizzle wraps the SQLite error.
        cause: { cause: { code: "SQLITE_BUSY" } },
      });
    });
  });

  it.each(["SQLITE_BUSY", "SQLITE_BUSY_SNAPSHOT", "SQLITE_LOCKED", "SQLITE_LOCKED_SHAREDCACHE"])(
    "AC-1: gives the lock hint for %s",
    async (code) => {
      vi.spyOn(Database.prototype, "prepare").mockImplementation(() => {
        throw new Database.SqliteError("database is locked", code);
      });

      const opened = await open();

      expect(opened.ok ? undefined : opened.error).toMatchObject({
        code: "STORAGE_UNAVAILABLE",
        hint: LOCK_HINT,
      });
    },
  );
});

describe("listRuns with an unreadable run", () => {
  it.each([
    ["a newer schema version", "UPDATE runs SET schema_version = schema_version + 1 WHERE id = ?"],
    [
      "broken JSON in the framework config",
      `UPDATE runs SET framework_config = '{"stored":' WHERE id = ?`,
    ],
    ["broken JSON in an attempt", `UPDATE attempts SET network = '{"stored":' WHERE run_id = ?`],
  ])(
    "AC-2: lists the two readable runs and logs one warning when a third is unreadable (%s)",
    async (_, damage) => {
      const oldest = runAt(1, 0, aTestResult().passed());
      const unreadable = runAt(2, 1_000, aTestResult().passed());
      const newest = runAt(3, 2_000, aTestResult().passed());
      const storage = await openStorage();
      for (const run of [oldest, unreadable, newest]) {
        expect((await storage.writeRun(run)).ok).toBe(true);
      }
      expect(connect().prepare(damage).run(unreadable.id).changes).toBe(1);

      const listed = await storage.listRuns({ limit: 10 });

      const citesTheSkippedRun: unknown = expect.stringContaining(unreadable.id);
      expect(listed).toEqual({ ok: true, value: [newest, oldest] });
      expect(logger.entries).toEqual([
        {
          level: "warn",
          message: "Skipped stored runs that cannot be read",
          context: {
            file: join(root, SQLITE_DATABASE_PATH),
            skipped: 1,
            reason: citesTheSkippedRun,
          },
        },
      ]);
    },
  );
});
