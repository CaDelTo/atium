import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Storage } from "@atium/core";
import { FakeLogger } from "@atium/core/testing";
import { afterEach, beforeEach, expect, it } from "vitest";
import { openSqliteStorage } from "../src/sqlite-storage.js";

let root = "";
let storage: Storage | undefined;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "atium-sqlite-limit-"));
});

afterEach(async () => {
  // Windows cannot delete a database that is still open.
  await storage?.close();
  storage = undefined;
  await rm(root, { recursive: true, force: true });
});

it("AC-1: listRuns accepts a limit of 500 and rejects 501 with a RangeError", async () => {
  const opened = await openSqliteStorage({ rootDir: root, logger: new FakeLogger() });
  if (!opened.ok) {
    throw opened.error;
  }
  storage = opened.value;

  expect(await storage.listRuns({ limit: 500 })).toEqual({ ok: true, value: [] });
  await expect(storage.listRuns({ limit: 501 })).rejects.toThrow(RangeError);
});
