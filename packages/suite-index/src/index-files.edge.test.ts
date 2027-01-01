import { chmod, mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FakeLogger } from "@atium/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { titlesOf, writeFiles } from "../test/project.js";
import { playwrightSpec } from "../test/source.js";
import { indexFiles } from "./index-files.js";

const settingsOf = () => ({ assertFunctionNames: [], i18n: false });
const specWith = (title: string): string => playwrightSpec(`test("${title}", () => {});`);

describe("indexFiles at the edges", () => {
  let base: string;
  let root: string;
  let logger: FakeLogger;

  beforeEach(async () => {
    base = await realpath(await mkdtemp(path.join(tmpdir(), "atium-index-edge-")));
    root = path.join(base, "suite");
    await mkdir(root);
    logger = new FakeLogger();
  });

  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  const index = (names: readonly string[], signal?: AbortSignal) =>
    indexFiles({
      root,
      files: names.map((name) => path.resolve(root, name)),
      settingsOf,
      logger,
      signal,
    });

  it.each([
    ["a.spec.tsx", "const view = <p>hi</p>;"],
    ["a.spec.js", "const view = <p>hi</p>;"],
    ["a.spec.ts", "const same = <T>(value: T): T => value;"],
  ])("indexes %s with the syntax its extension allows", async (name, line) => {
    await writeFiles(root, { [name]: playwrightSpec(line, 'test("renders", () => {});') });

    const indexed = await index([name]);

    expect(titlesOf(indexed)).toEqual([[name, ["renders"]]]);
    expect(logger.entries).toEqual([]);
  });

  it.each([
    ["with", "\uFEFF"],
    ["without", ""],
  ])("puts a first-line test at column 1 %s a byte order mark", async (_, mark) => {
    await writeFiles(root, { "a.spec.ts": `${mark}test("pays", () => {});` });

    const [file] = await index(["a.spec.ts"]);

    expect(file?.index.tests[0]?.range.start).toEqual({ line: 1, column: 1 });
  });

  it("warns with the relative path of a missing file and indexes the rest", async () => {
    await writeFiles(root, { "a.spec.ts": specWith("pays") });

    const indexed = await index(["sub/gone.spec.ts", "a.spec.ts"]);

    expect(titlesOf(indexed)).toEqual([["a.spec.ts", ["pays"]]]);
    expect(logger.entries).toMatchObject([
      { level: "warn", context: { file: "sub/gone.spec.ts" } },
    ]);
  });

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "leaves out an unreadable file with a warning",
    async () => {
      await writeFiles(root, { "a.spec.ts": specWith("pays"), "b.spec.ts": specWith("ships") });
      await chmod(path.join(root, "a.spec.ts"), 0o000);

      const indexed = await index(["a.spec.ts", "b.spec.ts"]);

      expect(titlesOf(indexed)).toEqual([["b.spec.ts", ["ships"]]]);
      expect(logger.entries).toMatchObject([{ level: "warn", context: { file: "a.spec.ts" } }]);
    },
  );

  // Creating a symlink to a file needs extra privileges on Windows.
  it.skipIf(process.platform === "win32")(
    "counts a file reached through a symlink once, under its real path",
    async () => {
      await writeFiles(root, { "real.spec.ts": specWith("pays") });
      await symlink(path.join(root, "real.spec.ts"), path.join(root, "alias.spec.ts"));

      const indexed = await index(["alias.spec.ts", "real.spec.ts"]);

      expect(titlesOf(indexed)).toEqual([["real.spec.ts", ["pays"]]]);
      expect(logger.entries).toEqual([]);
    },
  );

  it("gives the same warning example for any order of the files outside the root", async () => {
    await writeFiles(base, { "x.spec.ts": specWith("x"), "y.spec.ts": specWith("y") });

    await index(["../y.spec.ts", "../x.spec.ts"]);
    await index(["../x.spec.ts", "../y.spec.ts"]);

    const expected = {
      level: "warn",
      context: { files: 2, example: path.join(base, "x.spec.ts") },
    };
    expect(logger.entries).toMatchObject([expected, expected]);
  });

  it("rejects with the reason of a signal that is already aborted", async () => {
    await writeFiles(root, { "a.spec.ts": specWith("pays") });
    const reason = new Error("cancelled");

    const result = index(["a.spec.ts"], AbortSignal.abort(reason));

    await expect(result).rejects.toBe(reason);
  });

  // The search stops early on an abort and gives no files, which must not pass for an empty suite.
  it("rejects when the signal aborts before any file is found", async () => {
    const reason = new Error("cancelled");

    const result = index([], AbortSignal.abort(reason));

    await expect(result).rejects.toBe(reason);
  });

  it("rejects when the signal aborts during the last file", async () => {
    await writeFiles(root, { "a.spec.ts": specWith("pays") });
    const controller = new AbortController();
    const reason = new Error("cancelled");

    const result = indexFiles({
      root,
      files: [path.join(root, "a.spec.ts")],
      settingsOf: () => {
        controller.abort(reason);
        return settingsOf();
      },
      logger,
      signal: controller.signal,
    });

    await expect(result).rejects.toBe(reason);
  });

  it("gives an empty index without warnings for no files", async () => {
    const indexed = await index([]);

    expect(indexed).toEqual([]);
    expect(logger.entries).toEqual([]);
  });
});
