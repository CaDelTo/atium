import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { aRun, FakeLogger } from "@atium/core/testing";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SQLITE_DATABASE_PATH } from "../src/defaults.js";
import { openSqliteStorage } from "../src/sqlite-storage.js";

const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));

let root = "";
let connections: Database.Database[] = [];

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "atium-sqlite-after-race-"));
  await mkdir(dirname(join(root, SQLITE_DATABASE_PATH)));
});

afterEach(async () => {
  vi.restoreAllMocks();
  // Windows cannot delete a database that is still open.
  for (const connection of connections) {
    connection.close();
  }
  connections = [];
  await rm(root, { recursive: true, force: true });
});

/** A plain connection to the database, outside the storage. */
function connect(): Database.Database {
  const connection = new Database(join(root, SQLITE_DATABASE_PATH));
  connections.push(connection);
  return connection;
}

function open() {
  return openSqliteStorage({ rootDir: root, logger: new FakeLogger() });
}

describe("openSqliteStorage after losing or failing a migration", () => {
  it("applies the migration once and stays usable when another connection migrates first", async () => {
    const other = connect();
    const original = { ...Database.prototype };
    const spy = vi.spyOn(Database.prototype, "prepare").mockImplementation(function (
      this: Database.Database,
      source: string,
    ) {
      // Drizzle has already read which migrations are applied when it begins its transaction.
      if (source === "BEGIN") {
        spy.mockRestore();
        migrate(drizzle({ client: other }), { migrationsFolder });
      }
      return original.prepare.call(this, source);
    });
    const run = aRun().build();

    const loser = await open();
    const later = await open();

    if (!loser.ok || !later.ok) {
      expect.unreachable("both openings must succeed");
    }
    const written = await loser.value.writeRun(run);
    const read = await later.value.getRun(run.id);
    await loser.value.close();
    await later.value.close();
    expect(written.ok).toBe(true);
    expect(read.ok ? read.value?.id : read.error.code).toBe(run.id);
    expect(other.prepare("SELECT hash FROM __drizzle_migrations").pluck().all()).toEqual(
      readMigrationFiles({ migrationsFolder }).map(({ hash }) => hash),
    );
  });

  it("keeps the cause and no partial tables when a migration fails, and recovers once fixed", async () => {
    const database = connect();
    // The migration creates this table last, after all the others.
    database.exec("CREATE TABLE test_results (owner TEXT)");
    const tables = database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .pluck();

    const failed = await open();

    // Drizzle wraps the SQLite error, which is the part that says what happened.
    expect(failed.ok ? undefined : failed.error.cause).toHaveProperty(
      "cause.message",
      expect.stringContaining("already exists"),
    );
    expect(tables.all()).toEqual(["__drizzle_migrations", "test_results"]);

    database.exec("DROP TABLE test_results");
    const recovered = await open();
    if (recovered.ok) {
      await recovered.value.close();
    }
    expect(recovered.ok).toBe(true);
  });
});
