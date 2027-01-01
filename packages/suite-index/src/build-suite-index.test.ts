import { mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FakeLogger } from "@atium/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { titlesOf, writeFiles } from "../test/project.js";
import { playwrightSpec } from "../test/source.js";
import type { BuildSuiteIndexOptions } from "./build-suite-index.js";
import { buildSuiteIndex } from "./build-suite-index.js";
import type { FileSettings, SuiteIndex } from "./suite-index.js";

const settings = { assertFunctionNames: [], i18n: false };
const broken = "test('unfinished', () => {";

const specWith = (title: string): string =>
  playwrightSpec(`test("${title}", async ({ page }) => { await page.goto("/"); });`);

describe("buildSuiteIndex", () => {
  let directory: string;
  let root: string;
  let outside: string;
  let logger: FakeLogger;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "atium-suite-index-"));
    root = path.join(directory, "suite");
    outside = path.join(directory, "outside");
    await mkdir(root);
    logger = new FakeLogger();
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  const build = (overrides: Partial<BuildSuiteIndexOptions> = {}): Promise<SuiteIndex> =>
    buildSuiteIndex({
      root,
      include: ["."],
      exclude: [],
      settingsOf: () => settings,
      logger,
      ...overrides,
    });

  it("AC-1: leaves out a file with a syntax error, with a warning, and indexes the rest", async () => {
    await writeFiles(root, {
      "a.spec.ts": specWith("pays"),
      "tests/broken.spec.ts": broken,
      "z.spec.ts": specWith("refunds"),
    });

    const { files } = await build();

    expect(titlesOf(files)).toEqual([
      ["a.spec.ts", ["pays"]],
      ["z.spec.ts", ["refunds"]],
    ]);
    expect(logger.entries).toEqual([
      {
        level: "warn",
        message: expect.any(String) as unknown,
        context: expect.objectContaining({
          file: "tests/broken.spec.ts",
          error: expect.any(Error) as unknown,
        }) as unknown,
      },
    ]);
  });

  it("AC-1: indexes a project without tsconfig", async () => {
    await writeFiles(root, {
      "helpers/login.js": "export async function login(page) { await page.goto('/login'); }",
      "tests/checkout.spec.ts": specWith("pays"),
    });

    const { files } = await build();

    expect(titlesOf(files)).toEqual([
      ["helpers/login.js", []],
      ["tests/checkout.spec.ts", ["pays"]],
    ]);
    expect(files[0]?.index.helpers.map((helper) => helper.name)).toEqual(["login"]);
    expect(logger.entries).toEqual([]);
  });

  describe("outside the root", () => {
    const oneWarningAboutTwoFiles = [
      {
        level: "warn",
        message: expect.any(String) as unknown,
        context: expect.objectContaining({ files: 2 }) as unknown,
      },
    ];

    // The broken file would add its own warning if it were parsed.
    beforeEach(async () => {
      await writeFiles(outside, { "broken.spec.ts": broken, "secret.spec.ts": specWith("leaks") });
    });

    // Windows only lets administrators link to a file.
    it.skipIf(process.platform === "win32")(
      "AC-2: does not read a symlinked file that leaves the root",
      async () => {
        await writeFiles(root, { "a.spec.ts": specWith("pays") });
        await symlink(path.join(outside, "secret.spec.ts"), path.join(root, "linked.spec.ts"));

        const { files } = await build();

        expect(titlesOf(files)).toEqual([["a.spec.ts", ["pays"]]]);
        expect(logger.entries).toEqual([]);
      },
    );

    // The pattern goes alone: with another one, tinyglobby starts at the root and skips the link.
    it("AC-2: does not read through an include that enters a symlinked directory outside the root", async () => {
      await symlink(outside, path.join(root, "link"), "junction");

      const { files } = await build({ include: ["link/**/*.ts"] });

      expect(files).toEqual([]);
      expect(logger.entries).toEqual(oneWarningAboutTwoFiles);
    });

    it("AC-2: does not read files a glob matches outside the root", async () => {
      await writeFiles(root, { "a.spec.ts": specWith("pays") });

      const { files } = await build({ include: [".", "../outside/**/*.ts"] });

      expect(titlesOf(files)).toEqual([["a.spec.ts", ["pays"]]]);
      expect(logger.entries).toEqual(oneWarningAboutTwoFiles);
    });
  });

  it("covers the code files of an included directory, dot names included", async () => {
    const code = [".hidden/a.ts", "a.ts", "b.tsx", "c.mts", "d.cts", "e.js", "f.jsx", "g.mjs"];
    const names = [...code, "h.cjs", "data.json", "notes.md", "../other/a.ts"];
    await writeFiles(root, Object.fromEntries(names.map((name) => [`tests/${name}`, ""])));

    const { files } = await build({ include: ["tests"] });

    expect(files.map((file) => file.path)).toEqual(
      [...code, "h.cjs"].map((name) => `tests/${name}`),
    );
  });

  it("leaves out the excluded files, node_modules and .git", async () => {
    await writeFiles(root, {
      ".git/hook.js": "",
      "a.spec.ts": "",
      "legacy/b.spec.ts": "",
      "node_modules/x/index.js": "",
      "tests/node_modules/y/index.js": "",
    });

    const { files } = await build({ exclude: ["legacy/**"] });

    expect(files.map((file) => file.path)).toEqual(["a.spec.ts"]);
  });

  it("indexes each file with its own settings, also when they are asynchronous", async () => {
    const source = playwrightSpec('test("pays", () => { verifyCart(); });');
    await writeFiles(root, { "a.spec.ts": source, "tests/b.spec.ts": source });
    const settingsByFile: Readonly<Record<string, FileSettings>> = {
      "a.spec.ts": settings,
      "tests/b.spec.ts": { ...settings, assertFunctionNames: ["verifyCart"] },
    };

    const { files } = await build({ settingsOf: (file) => Promise.resolve(settingsByFile[file]) });

    expect(
      files.map(({ index }) => index.tests.map((test) => test.assertions.map(({ name }) => name))),
    ).toEqual([[[]], [["verifyCart"]]]);
  });

  it("leaves out a file without settings, without reading it or warning", async () => {
    await writeFiles(root, { "a.spec.ts": specWith("pays"), "ignored.spec.ts": broken });

    const { files } = await build({
      settingsOf: (file) => (file === "ignored.spec.ts" ? undefined : settings),
    });

    expect(titlesOf(files)).toEqual([["a.spec.ts", ["pays"]]]);
    expect(logger.entries).toEqual([]);
  });

  it("rejects with the error of settingsOf", async () => {
    await writeFiles(root, { "a.spec.ts": "" });
    const error = new Error("invalid ESLint config");

    await expect(build({ settingsOf: () => Promise.reject(error) })).rejects.toBe(error);
  });

  it("stops between files with the reason of the signal when it aborts", async () => {
    await writeFiles(root, { "a.spec.ts": "", "b.spec.ts": "" });
    const controller = new AbortController();
    const reason = new Error("cancelled by the user");
    const seen: string[] = [];
    const settingsOf = (file: string): FileSettings => {
      seen.push(file);
      controller.abort(reason);
      return settings;
    };

    await expect(build({ settingsOf, signal: controller.signal })).rejects.toBe(reason);
    expect(seen).toHaveLength(1);
  });
});
