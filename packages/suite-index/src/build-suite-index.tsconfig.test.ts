import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FakeLogger, HEAVY_TEST_TIMEOUT_MS } from "@atium/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { writeFiles } from "../test/project.js";
import { playwrightSpec } from "../test/source.js";
import { buildSuiteIndex } from "./build-suite-index.js";
import type { ResolvedSuiteFile } from "./suite-index.js";

// Expected values: docs/design/03-linter.md §11.4, "Módulos" and "Opciones del `tsconfig`".

type Sources = Readonly<Record<string, string>>;

const LOGIN = "helpers/login.ts";
const login = { [LOGIN]: "export function login() {}" };
const paths = { "@helpers/*": ["./helpers/*"] };
const json = JSON.stringify;

/** A spec with a test for each module, which calls its `login`. */
const specUsing = (...modules: readonly string[]): string =>
  playwrightSpec(
    ...modules.map((from, index) => {
      const name = `login${String(index)}`;
      return `import { login as ${name} } from "${from}"; test("${name}", () => { ${name}(); });`;
    }),
  );

/** The file each call of a file goes to, or `null` when it is unknown. */
const targetsOf = (file: ResolvedSuiteFile | undefined): unknown =>
  file?.calls.map(({ helper }) => helper?.file ?? null);

describe("buildSuiteIndex with a tsconfig", () => {
  let directory: string;
  let root: string;
  let logger: FakeLogger;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "atium-tsconfig-"));
    root = path.join(directory, "suite");
    await mkdir(root);
    logger = new FakeLogger();
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  /** Builds the index of a project and gives its files by path. */
  const build = async (
    sources: Sources,
    signal?: AbortSignal,
  ): Promise<ReadonlyMap<string, ResolvedSuiteFile>> => {
    await writeFiles(root, sources);
    const { files } = await buildSuiteIndex({
      root,
      include: ["."],
      exclude: [],
      settingsOf: () => ({ assertFunctionNames: [], i18n: false }),
      logger,
      signal,
    });
    return new Map(files.map((file) => [file.path, file]));
  };

  it.each<[string, string, Sources]>([
    ["paths", "@helpers/login", { "tsconfig.json": json({ compilerOptions: { paths } }) }],
    ["baseUrl", "helpers/login", { "tsconfig.json": '{ "compilerOptions": { "baseUrl": "." } }' }],
    [
      "paths it extends",
      "@helpers/login",
      {
        "config/base.json":
          '{ "compilerOptions": { "paths": { "@helpers/*": ["../helpers/*"] } } }',
        "tsconfig.json": '{ "extends": "./config/base.json" }',
      },
    ],
    [
      "a tsconfig above the root",
      "@helpers/login",
      {
        "../tsconfig.json":
          '{ "compilerOptions": { "paths": { "@helpers/*": ["./suite/helpers/*"] } } }',
      },
    ],
    [
      "a tsconfig it references",
      "@helpers/login",
      {
        "tsconfig.json": '{ "files": [], "references": [{ "path": "./tsconfig.e2e.json" }] }',
        "tsconfig.e2e.json": json({
          compilerOptions: { composite: true, paths },
          include: ["tests", "helpers"],
        }),
      },
    ],
    [
      "node16 in an ES module",
      "@helpers/login.js",
      {
        "package.json": '{ "type": "module" }',
        "tsconfig.json": json({
          compilerOptions: { module: "node16", moduleResolution: "node16", paths },
        }),
      },
    ],
    [
      "traceResolution",
      "@helpers/login",
      { "tsconfig.json": json({ compilerOptions: { traceResolution: true, paths } }) },
    ],
  ])(
    "AC-1: with tsconfig, resolves a path alias, and a relative import without extension: %s",
    async (_name, specifier, configs) => {
      const source = specUsing(specifier, "../helpers/login");

      const files = await build({ ...configs, ...login, "tests/a.spec.ts": source });

      expect(targetsOf(files.get("tests/a.spec.ts"))).toEqual([LOGIN, LOGIN]);
      expect(logger.entries).toEqual([]);
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it.each<[string, Sources]>([
    ["no config", {}],
    ["only a jsconfig.json", { "jsconfig.json": '{ "compilerOptions": { "baseUrl": "." } }' }],
  ])("AC-1: without tsconfig, leaves a path alias unresolved: %s", async (_name, config) => {
    const source = specUsing("helpers/login", "../helpers/login");

    const files = await build({ ...config, ...login, "tests/a.spec.ts": source });

    expect(targetsOf(files.get("tests/a.spec.ts"))).toEqual([null, LOGIN]);
    expect(logger.entries).toEqual([]);
  });

  it(
    "AC-2: does not follow a path alias to a file outside the root",
    async () => {
      const files = await build({
        ...login,
        "../outside/login.ts": "export function login() {}",
        "tests/a.spec.ts": specUsing("@outside/login", "@helpers/login"),
        "tsconfig.json": json({
          compilerOptions: { paths: { ...paths, "@outside/*": ["../outside/*"] } },
        }),
      });

      expect([...files.keys()]).toEqual([LOGIN, "tests/a.spec.ts"]);
      expect(targetsOf(files.get("tests/a.spec.ts"))).toEqual([null, LOGIN]);
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it.each([
    ["outside its include", "other/b.spec.ts"],
    ["a .js without allowJs", "tests/b.spec.js"],
  ])(
    "resolves only relative imports in a file the tsconfig does not cover, without warning: %s",
    async (_name, uncovered) => {
      const source = specUsing("@helpers/login", "../helpers/login");

      const files = await build({
        ...login,
        "tests/a.spec.ts": source,
        [uncovered]: source,
        "tsconfig.json": json({ compilerOptions: { paths }, include: ["tests"] }),
      });

      expect(targetsOf(files.get("tests/a.spec.ts"))).toEqual([LOGIN, LOGIN]);
      expect(targetsOf(files.get(uncovered))).toEqual([null, LOGIN]);
      expect(logger.entries).toEqual([]);
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it.each([
    ["node16", { module: "node16", moduleResolution: "node16" }],
    ["traceResolution", { traceResolution: true }],
  ])(
    "resolves a relative import without extension next to an alias: %s",
    async (_name, options) => {
      const files = await build({
        ...login,
        "package.json": '{ "type": "module" }',
        "tests/a.spec.ts": specUsing("../helpers/login", "@helpers/login.js"),
        "tsconfig.json": json({ compilerOptions: { ...options, paths } }),
      });

      expect(targetsOf(files.get("tests/a.spec.ts"))).toEqual([LOGIN, LOGIN]);
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it.each([
    ["invalid JSON", "../helpers/login", '{ "compilerOptions": {'],
    [
      "a missing extends",
      "@helpers/login",
      json({ extends: "./missing.json", compilerOptions: { paths } }),
    ],
  ])(
    "uses what it can of a tsconfig with errors and warns once: %s",
    async (_name, specifier, config) => {
      const source = specUsing(specifier);

      const files = await build({
        ...login,
        "more/b.spec.ts": source,
        "tests/a.spec.ts": source,
        "tsconfig.json": config,
      });

      expect(targetsOf(files.get("more/b.spec.ts"))).toEqual([LOGIN]);
      expect(targetsOf(files.get("tests/a.spec.ts"))).toEqual([LOGIN]);
      expect(logger.entries.map(({ level }) => level)).toEqual(["warn"]);
      // The design asks for the path of the tsconfig, not for where the warning carries it.
      expect(json(logger.entries)).toContain("tsconfig.json");
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it(
    "rejects with the reason of a signal that aborts while it reads the tsconfigs",
    async () => {
      const controller = new AbortController();
      const reason = new Error("cancelled by the user");
      // The files are valid, so the first warning is about a tsconfig.
      logger.warn = () => {
        controller.abort(reason);
      };
      const broken = { "a/tsconfig.json": "{", "b/tsconfig.json": "{" };
      const specs = { "a/a.spec.ts": specUsing("./x"), "b/b.spec.ts": specUsing("./x") };

      await expect(build({ ...broken, ...specs }, controller.signal)).rejects.toBe(reason);
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it(
    "counts an import through a path alias as a reference to the export",
    async () => {
      const files = await build({
        ...login,
        "tests/a.spec.ts": specUsing("@helpers/login"),
        "tsconfig.json": json({ compilerOptions: { paths } }),
      });

      expect(files.get(LOGIN)?.exports.map(({ references }) => references)).toEqual([
        [{ file: "tests/a.spec.ts", kind: "import", typeOnly: false }],
      ]);
    },
    HEAVY_TEST_TIMEOUT_MS,
  );
});
