import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Run, Storage } from "@atium/core";
import { aTestResult, FakeLogger } from "@atium/core/testing";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SQLITE_DATABASE_PATH } from "../src/defaults.js";
import { runAt } from "../src/runs.test-support.js";
import { openSqliteStorage } from "../src/sqlite-storage.js";

/** Hint of the errors that are not about a lock (15-storage.md §23.6, "Base bloqueada"). */
const GENERAL_HINT =
  "Check that its directory is writable and that no other program locks it. Deleting the file starts a new, empty history.";

/** Stands for run data inside a broken JSON column. */
const SECRET = "s3cret-token";

const oldest = runAt(1, 0, aTestResult().passed());
const middle = runAt(2, 1_000, aTestResult().passed());
const newest = runAt(3, 2_000, aTestResult().passed());

let root = "";
let logger = new FakeLogger();
let connections: Database.Database[] = [];
let storages: Storage[] = [];

beforeEach(async () => {
  // The storage may resolve symlinks, and the temporary directory of macOS is one.
  root = await realpath(await mkdtemp(join(tmpdir(), "atium-sqlite-edge-")));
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

async function storageWith(...runs: Run[]): Promise<Storage> {
  const opened = await openSqliteStorage({ rootDir: root, logger });
  if (!opened.ok) {
    throw opened.error;
  }
  storages.push(opened.value);
  for (const run of runs) {
    expect((await opened.value.writeRun(run)).ok).toBe(true);
  }
  return opened.value;
}

/** Runs `sql` through a plain connection, outside the storage. */
function execute(sql: string): void {
  const connection = new Database(join(root, SQLITE_DATABASE_PATH));
  connections.push(connection);
  connection.exec(sql);
}

/** Leaves `run` readable by SQLite but not by the model. */
function damage(...runs: Run[]): void {
  for (const run of runs) {
    execute(`UPDATE runs SET framework_name = 'mocha' WHERE id = '${run.id}'`);
  }
}

describe("the hint of an error that is not about a lock", () => {
  it.each(["SQLITE_CANTOPEN", "SQLITE_READONLY", "SQLITE_CORRUPT"])(
    "stays the general one for %s",
    async (code) => {
      vi.spyOn(Database.prototype, "prepare").mockImplementation(() => {
        throw new Database.SqliteError("cannot use the database", code);
      });

      const opened = await openSqliteStorage({ rootDir: root, logger });

      expect(opened.ok ? undefined : opened.error).toMatchObject({
        code: "STORAGE_UNAVAILABLE",
        hint: GENERAL_HINT,
      });
    },
  );
});

describe("listRuns at the edges of skipping unreadable runs", () => {
  it("returns the error of the most recent run, without a warning, when none of several can be read", async () => {
    const storage = await storageWith(oldest, newest);
    damage(oldest, newest);

    const listed = await storage.listRuns({ limit: 10 });

    const citesTheNewest: unknown = expect.stringContaining(newest.id);
    expect(listed.ok ? undefined : listed.error).toMatchObject({
      code: "MODEL_INVALID",
      message: citesTheNewest,
    });
    expect(logger.entries).toEqual([]);
  });

  it("logs a single warning with the count and the reason of the most recent skipped run", async () => {
    const readable = runAt(4, 3_000, aTestResult().passed());
    const storage = await storageWith(oldest, middle, newest, readable);
    damage(oldest, newest);

    const listed = await storage.listRuns({ limit: 10 });

    const citesTheNewest: unknown = expect.stringContaining(newest.id);
    expect(listed).toEqual({ ok: true, value: [readable, middle] });
    expect(logger.entries).toMatchObject([
      { level: "warn", context: { skipped: 2, reason: citesTheNewest } },
    ]);
  });

  it("counts a skipped run towards the limit instead of reading an older one", async () => {
    const storage = await storageWith(oldest, middle, newest);
    damage(middle);

    const listed = await storage.listRuns({ limit: 2 });

    expect(listed).toEqual({ ok: true, value: [newest] });
  });

  it("returns MODEL_INVALID when the only run within the limit is unreadable", async () => {
    const storage = await storageWith(oldest, newest);
    damage(newest);

    const listed = await storage.listRuns({ limit: 1 });

    expect(listed.ok ? undefined : listed.error.code).toBe("MODEL_INVALID");
  });

  it.each(["attempts", "test_results"])(
    "fails the whole list when SQLite cannot read the %s table",
    async (table) => {
      const storage = await storageWith(oldest, newest);
      execute(`PRAGMA foreign_keys = OFF; DROP TABLE ${table}`);

      const listed = await storage.listRuns({ limit: 10 });

      expect(listed.ok ? undefined : listed.error).toMatchObject({
        code: "STORAGE_UNAVAILABLE",
        hint: GENERAL_HINT,
      });
      expect(logger.entries).toEqual([]);
    },
  );
});

describe("a damaged column", () => {
  it.each([
    [
      "JSON in runs.framework_config",
      `UPDATE runs SET framework_config = '{"${SECRET}":' WHERE id = `,
    ],
    ["JSON in attempts.network", `UPDATE attempts SET network = '{"${SECRET}":' WHERE run_id = `],
  ])(
    "is reported by the warning of listRuns without its text or advice to delete (%s)",
    async (_, update) => {
      const storage = await storageWith(oldest, newest);
      execute(`${update}'${newest.id}'`);

      await storage.listRuns({ limit: 10 });

      expect(logger.entries).toHaveLength(1);
      expect(JSON.stringify(logger.entries)).not.toContain(SECRET);
      expect(JSON.stringify(logger.entries)).not.toMatch(/delet/i);
    },
  );

  it("is reported by the warning of listRuns without its text when it is a flag that holds one", async () => {
    const storage = await storageWith(oldest, newest);
    execute(`UPDATE test_results SET detail_truncated = '${SECRET}' WHERE run_id = '${newest.id}'`);

    await storage.listRuns({ limit: 10 });

    expect(logger.entries).toHaveLength(1);
    expect(JSON.stringify(logger.entries)).not.toContain(SECRET);
  });

  it("makes getRun name the run, not its content, when it is the framework config", async () => {
    const storage = await storageWith(newest);
    execute(`UPDATE runs SET framework_config = '{"${SECRET}":'`);

    const read = await storage.getRun(newest.id);

    const error = read.ok ? undefined : read.error;
    expect(error?.code).toBe("MODEL_INVALID");
    expect(error?.message).toContain(newest.id);
    expect(error?.message).not.toContain(SECRET);
  });
});
