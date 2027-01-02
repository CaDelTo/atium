import fs from "node:fs";
import { chmod, mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { FakeLogger, HEAVY_TEST_TIMEOUT_MS } from "@atium/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { linkFile, writeFiles } from "../test/project.js";
import { playwrightSpec } from "../test/source.js";
import { buildSuiteIndex } from "./build-suite-index.js";

// Expected values: docs/design/03-linter.md §11.4, "Opciones del `tsconfig`", and ADR-0030.

type Sources = Readonly<Record<string, string>>;
type Target = string | null;

const ONE = "one/login.ts";
const TWO = "two/login.ts";
const LOGIN_SOURCE = "export function login() {}";
const json = JSON.stringify;
const onlyA = { files: ["tests/a.spec.ts"] };
// Not after a separator: that would be an absolute path.
const RELATIVE_TSCONFIG = /(?<![\\/])\be2e\/tsconfig\.json/u;

/** A tsconfig whose alias `@h` goes to a directory, which tells which tsconfig a file uses. */
const aliasTo = (directory: string, rest: object = {}): string =>
  json({ compilerOptions: { paths: { "@h/*": [`${directory}/*`] } }, ...rest });

/** A tsconfig that covers no file and only references others. */
const referencing = (...references: readonly string[]): string =>
  json({ files: [], references: references.map((reference) => ({ path: reference })) });

/** References a directory whose tsconfig references the given files and then one that covers a.spec.ts. */
const nested = (...before: readonly string[]): Sources => ({
  "tsconfig.json": referencing("./configs"),
  "configs/tsconfig.json": referencing(...before, "./tsconfig.leaf.json"),
  "configs/tsconfig.leaf.json": aliasTo("../one", { files: ["../tests/a.spec.ts"] }),
});

const withBadPattern = (bad: unknown): Sources => ({
  "e2e/tsconfig.json": json({
    compilerOptions: { paths: { "@bad/*": bad, "@h/*": ["../one/*"] } },
  }),
});

/** A spec with a test for each module, which calls its `login`. */
const specUsing = (...modules: readonly string[]): string =>
  playwrightSpec(
    ...modules.map((from, index) => {
      const name = `login${String(index)}`;
      return `import { login as ${name} } from "${from}"; test("${name}", () => { ${name}(); });`;
    }),
  );

/** Records the real path of every file that is read, and lets the reads through. */
const recordReads = (): (() => readonly string[]) => {
  const spies = [
    vi.spyOn(fs, "readFileSync"),
    vi.spyOn(fs, "openSync"),
    vi.spyOn(fs.promises, "readFile"),
    vi.spyOn(fs.promises, "open"),
  ];
  syncBuiltinESMExports();
  return () =>
    spies
      .flatMap((spy) => spy.mock.calls.map(([file]) => file))
      .filter((file) => typeof file === "string")
      .map((file) => (fs.existsSync(file) ? fs.realpathSync.native(file) : file));
};

describe("buildSuiteIndex reading tsconfig files", { timeout: HEAVY_TEST_TIMEOUT_MS }, () => {
  let root: string;
  let outside: string;
  let logger: FakeLogger;

  beforeEach(async () => {
    const directory = await realpath(await mkdtemp(path.join(tmpdir(), "atium-tsconfig-files-")));
    root = path.join(directory, "suite");
    outside = path.join(directory, "outside");
    await mkdir(root);
    logger = new FakeLogger();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    syncBuiltinESMExports();
    await rm(path.dirname(root), { recursive: true, force: true });
  });

  /** Indexes a project with both helpers and gives the file that each call of each file goes to. */
  const targets = async (
    sources: Sources,
  ): Promise<Readonly<Record<string, readonly Target[]>>> => {
    await writeFiles(root, { [ONE]: LOGIN_SOURCE, [TWO]: LOGIN_SOURCE, ...sources });
    const { files } = await buildSuiteIndex({
      root,
      include: ["."],
      exclude: [],
      settingsOf: () => ({ assertFunctionNames: [], i18n: false }),
      logger,
    });
    return Object.fromEntries(
      files.map((file) => [file.path, file.calls.map(({ helper }) => helper?.file ?? null)]),
    );
  };

  it("AC-2: with a tsconfig, does not read the target of a symlink or of an import outside the root", async ({
    skip,
  }) => {
    await writeFiles(outside, { "linked.ts": LOGIN_SOURCE, "imported.ts": LOGIN_SOURCE });
    await linkFile(path.join(outside, "linked.ts"), path.join(root, "linked.ts"), skip);
    const reads = recordReads();

    const found = await targets({
      "tests/a.spec.ts": specUsing("../../outside/imported", "../linked", "@h/login"),
      "tsconfig.json": aliasTo("./one"),
    });

    expect(found["tests/a.spec.ts"]).toEqual([null, null, ONE]);
    // Without these two, an empty list could mean that the spies see nothing.
    expect(reads()).toContain(path.join(root, "tsconfig.json"));
    expect(reads()).toContain(path.join(root, "tests/a.spec.ts"));
    expect(reads().filter((file) => file.startsWith(outside))).toEqual([]);
  });

  // The last column is the target of a.spec.ts and the one of b.spec.ts.
  it.each<[string, Sources, readonly [Target, Target]]>([
    ["only one is in files", { "tsconfig.json": aliasTo("./one", onlyA) }, [ONE, null]],
    [
      "the nearest covers one and the one above covers both",
      {
        "tsconfig.json": aliasTo("./two"),
        "tests/tsconfig.json": aliasTo("../one", { files: ["a.spec.ts"] }),
      },
      [ONE, null],
    ],
    [
      "the first reference as written wins",
      {
        "tsconfig.json": referencing("./tsconfig.z.json", "./tsconfig.a.json"),
        "tsconfig.z.json": aliasTo("./two", onlyA),
        "tsconfig.a.json": aliasTo("./one"),
      },
      [TWO, ONE],
    ],
    [
      "the references of the first go before the second",
      {
        "tsconfig.json": referencing("./tsconfig.first.json", "./tsconfig.second.json"),
        "tsconfig.first.json": referencing("./tsconfig.leaf.json"),
        "tsconfig.leaf.json": aliasTo("./one", onlyA),
        "tsconfig.second.json": aliasTo("./two"),
      },
      [ONE, TWO],
    ],
    ["a reference of a referenced directory", nested(), [ONE, null]],
    ["a circular reference", nested("../tsconfig.json"), [ONE, null]],
    ["a reference to a missing file", nested("./missing.json"), [ONE, null]],
  ])("gives each file of a directory its own tsconfig: %s", async (_name, configs, [a, b]) => {
    const spec = specUsing("@h/login");

    const found = await targets({ "tests/a.spec.ts": spec, "tests/b.spec.ts": spec, ...configs });

    expect(found).toMatchObject({ "tests/a.spec.ts": [a], "tests/b.spec.ts": [b] });
    expect(logger.entries).toEqual([]);
  });

  it("does not cover a file that is only reached through an import", async () => {
    const found = await targets({
      "flows/login.ts": 'import { login as go } from "@h/login"; export function login() { go(); }',
      "tests/a.spec.ts": specUsing("@h/login", "../flows/login"),
      "tsconfig.json": aliasTo("./one", { include: ["tests"] }),
    });

    expect(found).toMatchObject({
      "flows/login.ts": [null],
      "tests/a.spec.ts": [ONE, "flows/login.ts"],
    });
    expect(logger.entries).toEqual([]);
  });

  it.each<[string, Sources, Target]>([
    [
      "a circular extends",
      {
        "e2e/tsconfig.json": aliasTo("../one", { extends: "./base.json" }),
        "e2e/base.json": '{ "extends": "./tsconfig.json" }',
      },
      ONE,
    ],
    ["a null paths pattern", withBadPattern(null), ONE],
    ["a paths pattern with null", withBadPattern([null]), ONE],
    ["a paths pattern with a number", withBadPattern([5]), ONE],
    [
      "a null reference, which covers nothing",
      { "e2e/tsconfig.json": aliasTo("../one", { references: [null] }) },
      null,
    ],
  ])("warns once and uses what it can: %s", async (_name, configs, aliased) => {
    const source = specUsing("@bad/login", "@h/login", "../one/login");

    const found = await targets({ "e2e/a.spec.ts": source, "e2e/b.spec.ts": source, ...configs });

    const expected = [null, aliased, ONE];
    expect(found).toMatchObject({ "e2e/a.spec.ts": expected, "e2e/b.spec.ts": expected });
    expect(logger.entries.map(({ level }) => level)).toEqual(["warn"]);
    expect(json(logger.entries)).toMatch(RELATIVE_TSCONFIG);
  });

  // Permissions do not apply to root, and chmod does not restrict reads on Windows.
  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "warns once about a tsconfig it cannot read, which covers nothing",
    async () => {
      await writeFiles(root, { "e2e/tsconfig.json": aliasTo("../one") });
      await chmod(path.join(root, "e2e/tsconfig.json"), 0o000);

      const found = await targets({ "e2e/a.spec.ts": specUsing("@h/login", "../one/login") });

      expect(found["e2e/a.spec.ts"]).toEqual([null, ONE]);
      expect(logger.entries.map(({ level }) => level)).toEqual(["warn"]);
      expect(json(logger.entries)).toMatch(RELATIVE_TSCONFIG);
    },
  );

  it("reads the paths of a symlinked tsconfig relative to the link", async ({ skip }) => {
    await writeFiles(outside, { [ONE]: LOGIN_SOURCE, "tsconfig.json": aliasTo("./one") });
    await linkFile(path.join(outside, "tsconfig.json"), path.join(root, "tsconfig.json"), skip);

    const found = await targets({ "tests/a.spec.ts": specUsing("@h/login") });

    expect(found["tests/a.spec.ts"]).toEqual([ONE]);
    expect(logger.entries).toEqual([]);
  });
});
