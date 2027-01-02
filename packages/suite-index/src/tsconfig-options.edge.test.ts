import { mkdtemp, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FakeLogger, HEAVY_TEST_TIMEOUT_MS } from "@atium/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { writeFiles } from "../test/project.js";
import { playwrightSpec } from "../test/source.js";
import { buildSuiteIndex } from "./build-suite-index.js";
import { loadTsconfigOptions } from "./tsconfig-options.js";

// Expected values: docs/design/03-linter.md §11.4, "Módulos" and "Opciones del `tsconfig`".

type Sources = Readonly<Record<string, string>>;

const LOGIN = "helpers/login.ts";
const LOGIN_SOURCE = "export function login() {}";
const json = JSON.stringify;
const paths = { "@helpers/*": ["./helpers/*"] };

const specUsing = (module: string): string =>
  playwrightSpec(`import { login } from "${module}"; test("logs in", () => { login(); });`);

describe("tsconfig options edge cases", { timeout: HEAVY_TEST_TIMEOUT_MS }, () => {
  let root: string;
  let logger: FakeLogger;

  beforeEach(async () => {
    // The space is on purpose: the root and the tsconfig path both hold it.
    root = await realpath(await mkdtemp(path.join(tmpdir(), "atium tsconfig edge ")));
    logger = new FakeLogger();
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  /** Indexes a project and gives the file that the calls of each spec go to. */
  const targets = async (sources: Sources): Promise<Readonly<Record<string, unknown>>> => {
    await writeFiles(root, sources);
    const { files } = await buildSuiteIndex({
      root,
      include: ["."],
      exclude: [],
      settingsOf: () => ({ assertFunctionNames: [], i18n: false }),
      logger,
    });
    return Object.fromEntries(
      files
        .filter((file) => file.path.includes(".spec."))
        .map((file) => [file.path, file.calls.map(({ helper }) => helper?.file ?? null)]),
    );
  };

  it.each<[string, string, readonly [string | null, string | null]]>([
    ["covers only the first by path", "tests/a.spec.ts", [LOGIN, null]],
    ["covers only the second", "tests/b.spec.ts", [null, LOGIN]],
  ])(
    "gives options only to the covered file of a directory and extension: the tsconfig %s",
    async (_name, included, [first, second]) => {
      const source = specUsing("@helpers/login");

      const found = await targets({
        [LOGIN]: LOGIN_SOURCE,
        "tests/b.spec.ts": source,
        "tests/a.spec.ts": source,
        "tsconfig.json": json({ compilerOptions: { paths }, include: [included] }),
      });

      expect(found).toEqual({ "tests/a.spec.ts": [first], "tests/b.spec.ts": [second] });
    },
  );

  it("gives no options to an uncovered file with another extension or in another directory", async () => {
    const source = specUsing("@helpers/login");

    const found = await targets({
      [LOGIN]: LOGIN_SOURCE,
      "tests/a.spec.ts": source,
      "tests/c.spec.tsx": source,
      "tests/sub/d.spec.ts": source,
      "tsconfig.json": json({ compilerOptions: { paths }, include: ["tests/a.spec.ts"] }),
    });

    expect(found).toEqual({
      "tests/a.spec.ts": [LOGIN],
      "tests/c.spec.tsx": [null],
      "tests/sub/d.spec.ts": [null],
    });
  });

  it("follows the alias of the nearest tsconfig, not of the one above", async () => {
    const source = specUsing("@helpers/login");

    const found = await targets({
      [LOGIN]: LOGIN_SOURCE,
      "e2e/helpers/login.ts": LOGIN_SOURCE,
      "e2e/a.spec.ts": source,
      "tests/a.spec.ts": source,
      "tsconfig.json": json({ compilerOptions: { paths } }),
      "e2e/tsconfig.json": json({ compilerOptions: { paths } }),
    });

    expect(found).toEqual({
      "e2e/a.spec.ts": ["e2e/helpers/login.ts"],
      "tests/a.spec.ts": [LOGIN],
    });
  });

  it("leaves a package import unresolved although a file has its name", async () => {
    const found = await targets({
      "lodash.ts": LOGIN_SOURCE,
      "a.spec.ts": specUsing("lodash"),
      "tsconfig.json": json({ compilerOptions: { paths } }),
    });

    expect(found).toEqual({ "a.spec.ts": [null] });
  });

  it.each(["@helpers/login", "@helpers/login.js"])(
    "resolves an alias to the .js next to a .d.ts: %s",
    async (specifier) => {
      const found = await targets({
        "helpers/login.js": LOGIN_SOURCE,
        "helpers/login.d.ts": "export declare function login(): void;",
        "a.spec.ts": specUsing(specifier),
        "tsconfig.json": json({ compilerOptions: { paths } }),
      });

      expect(found).toEqual({ "a.spec.ts": ["helpers/login.js"] });
    },
  );

  it("follows an alias in paths with spaces and non-ASCII characters", async () => {
    const found = await targets({
      "page objects/inicio sesión.ts": LOGIN_SOURCE,
      "mis tests/año.spec.ts": specUsing("@po/inicio sesión"),
      "tsconfig.json": json({ compilerOptions: { paths: { "@po/*": ["./page objects/*"] } } }),
    });

    expect(found).toEqual({ "mis tests/año.spec.ts": ["page objects/inicio sesión.ts"] });
    expect(logger.entries).toEqual([]);
  });

  it("does not read a configuration over 1 MiB, and warns", async () => {
    const huge = json({ compilerOptions: { paths } });

    const found = await targets({
      [LOGIN]: LOGIN_SOURCE,
      "a.spec.ts": specUsing("@helpers/login"),
      "huge.json": huge + " ".repeat(1_048_577 - huge.length),
      "tsconfig.json": '{ "extends": "./huge.json" }',
    });

    expect(found).toEqual({ "a.spec.ts": [null] });
    expect(logger.entries.map(({ level }) => level)).toEqual(["warn"]);
  });

  // `/dev/null` stands for `/dev/zero`, which would never end if it were read.
  it.skipIf(process.platform === "win32")(
    "does not read a device that a tsconfig extends, and warns",
    async () => {
      await symlink("/dev/null", path.join(root, "device.json"));

      const found = await targets({
        [LOGIN]: LOGIN_SOURCE,
        "a.spec.ts": specUsing("@helpers/login"),
        "tsconfig.json": json({ extends: "./device.json", compilerOptions: { paths } }),
      });

      expect(found).toEqual({ "a.spec.ts": [LOGIN] });
      expect(logger.entries.map(({ level }) => level)).toEqual(["warn"]);
    },
  );

  it("warns about an invalid option and still follows the alias", async () => {
    const found = await targets({
      [LOGIN]: LOGIN_SOURCE,
      "a.spec.ts": specUsing("@helpers/login"),
      "tsconfig.json": json({ compilerOptions: { target: "nope", paths } }),
    });

    expect(found).toEqual({ "a.spec.ts": [LOGIN] });
    expect(logger.entries.map(({ level }) => level)).toEqual(["warn"]);
    expect(json(logger.entries)).toContain("tsconfig.json");
  });

  it("gives no options, without warning, to a file that disappears before it is asked", async () => {
    await writeFiles(root, { "tsconfig.json": json({ compilerOptions: { paths } }) });
    const files = ["tests/gone.spec.ts", "tests/lost.spec.ts"];

    const optionsOf = await loadTsconfigOptions({ root, files, logger });

    expect(files.map(optionsOf)).toEqual([undefined, undefined]);
    expect(logger.entries).toEqual([]);
  });
});
