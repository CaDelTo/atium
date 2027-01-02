import { mkdir, symlink, writeFile } from "node:fs/promises";
import * as path from "node:path";
import { HEAVY_TEST_TIMEOUT_MS } from "@atium/core/testing";
import atium from "@atium/eslint-plugin";
import { describe, expect, it } from "vitest";
import { useTempDir } from "../../test/temp-dir.js";
import { LINT } from "../messages.js";
import { UsageError } from "../usage-error.js";
import { runEslint } from "./eslint-runner.js";
import type { EslintRun } from "./eslint-runner.js";
import { readRuleCatalog } from "./rule-catalog.js";

// Expected values come from 03-linter.md §11.1, §11.5 and §11.10, and
// 18-cli-config.md §26.2.

type Files = Readonly<Record<string, string>>;

const cwd = useTempDir("atium-runner-");
const other = useTempDir("atium-runner-outside-");
const catalog = readRuleCatalog(atium.rules);

const WAIT = "page.waitForTimeout(1);\n";
const SPEC = `function open(page, url) { return page.goto(url); }
test("adds", async ({ page }) => { await page.waitForTimeout(1); });
`;
const OWN_ONLY = `{ plugins: { atium }, rules: { "atium/no-hard-wait": "error" } }`;

/** An `eslint.config.mjs` whose default export is this array, with the plugin as `atium`. */
function eslintConfig(...configs: string[]): Files {
  // By URL, because the project has no node_modules.
  const plugin = import.meta.resolve("@atium/eslint-plugin");
  const text = `import atium from "${plugin}";\nexport default [${configs.join(", ")}];\n`;
  return { "eslint.config.mjs": text };
}

async function analyze(files: Files, paths = ["."], exclude: string[] = []): Promise<EslintRun> {
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(cwd(), name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, text);
  }
  return runEslint({ cwd: cwd(), paths, exclude, catalog });
}

/** The rules that reported in each file other than the ESLint config. */
function reported({ files }: EslintRun): Record<string, (string | null)[]> {
  const specs = files.filter(({ file }) => file !== "eslint.config.mjs");
  return Object.fromEntries(specs.map((f) => [f.file, f.messages.map(({ ruleId }) => ruleId)]));
}

async function expectUsageError(run: Promise<EslintRun>, message: string): Promise<void> {
  const error: unknown = await run.catch((thrown: unknown) => thrown);
  expect(error).toBeInstanceOf(UsageError);
  expect(error).toMatchObject({ message: expect.stringContaining(message) as string });
}

describe("runEslint", { timeout: HEAVY_TEST_TIMEOUT_MS }, () => {
  it("uses the recommended preset without an ESLint config", async () => {
    const run = await analyze({ "a.spec.ts": WAIT });

    expect(reported(run)).toEqual({ "a.spec.ts": ["atium/no-hard-wait"] });
    expect(run).toMatchObject({ hasProjectConfig: false, hasOwnRules: true });
  });

  it("runs only the catalogue rules of the project config", async () => {
    const foreign = `{
      plugins: { x: { rules: { boom: { create: () => { throw new Error("ran"); } } } } },
      rules: { "x/boom": "error", "no-var": "error" },
    }`;
    const spec = `var a = 1;\ntest.only("adds", () => {});\n${WAIT}`;

    const run = await analyze({
      "a.spec.ts": spec,
      ...eslintConfig("...atium.configs.recommended", foreign),
    });

    expect(reported(run)["a.spec.ts"]).toEqual([
      "playwright/no-focused-test",
      "atium/no-hard-wait",
    ]);
    expect(run.hasProjectConfig).toBe(true);
  });

  it.each([
    ["an own rule is on", OWN_ONLY, true],
    ["every own rule is off", `{ plugins: { atium }, rules: { "atium/no-hard-wait": 0 } }`, false],
    ["only foreign rules are on", `{ rules: { "no-var": "error" } }`, false],
  ])("tells whether %s", async (_case, config, expected) => {
    const run = await analyze({ "a.spec.js": WAIT, ...eslintConfig(config) });

    expect(run.hasOwnRules).toBe(expected);
  });

  it("does not claim that own rules are off when no file can be parsed", async () => {
    const run = await analyze({ "a.spec.ts": "const = ;\n" });

    expect(run.hasOwnRules).toBe(true);
    expect(run.files).toMatchObject([{ messages: [{ fatal: true }], index: undefined }]);
  });

  it.each([
    ["typescript-eslint", "a.spec.ts", "...atium.configs.recommended"],
    ["default ESLint", "a.spec.js", OWN_ONLY],
  ])("indexes the tests of a file read by the %s parser", async (_parser, file, config) => {
    const run = await analyze({ [file]: SPEC, ...eslintConfig(config) }, [file]);

    expect(run.files).toMatchObject([{ file, index: { tests: [{ titlePath: ["adds"] }] } }]);
  });

  it("keeps a file that only the project parser reads, without an index", async () => {
    const parser = `{ files: ["**/*.vue"], languageOptions: { parser: { parse: (text) => {
      const loc = { start: { line: 1, column: 0 }, end: { line: 1, column: 0 } };
      return { type: "Program", body: [], tokens: [], comments: [], range: [0, text.length], loc };
    } } } }`;

    const run = await analyze(
      { "a.vue": "<template></template>\n", ...eslintConfig(OWN_ONLY, parser) },
      ["a.vue"],
    );

    expect(run.files).toMatchObject([{ file: "a.vue", messages: [], index: undefined }]);
  });

  it("gives POSIX paths relative to cwd, also with spaces, brackets and Unicode", async () => {
    const file = "tests/año [1]/a b.spec.ts";

    const run = await analyze({ [file]: WAIT }, [file]);

    expect(run.files.map((linted) => linted.file)).toEqual([file]);
  });

  it("keeps the messages silenced by eslint-disable apart", async () => {
    const run = await analyze({ "a.spec.ts": `// eslint-disable-next-line\n${WAIT}` });

    expect(run.files).toMatchObject([
      { messages: [], suppressedMessages: [{ ruleId: "atium/no-hard-wait" }] },
    ]);
  });

  it.each(["tests/x", "./tests/x", "**/x/**"])("leaves out what %s excludes", async (pattern) => {
    const files = { "tests/x/a.spec.ts": WAIT, "tests/b.spec.ts": WAIT };

    const run = await analyze(files, ["tests"], [pattern]);

    expect(run.files.map(({ file }) => file)).toEqual(["tests/b.spec.ts"]);
  });

  it.each<[string, Files, string[]]>([
    ["a missing file", { "a.spec.ts": WAIT }, ["a.spec.ts", "missing.spec.ts"]],
    ["a glob without matches", { "a.spec.ts": WAIT }, ["x/*.ts"]],
    ["a directory that is all excluded", { "x/a.spec.ts": WAIT }, ["x"]],
    ["a project without code", { "README.md": "" }, ["."]],
  ])("rejects %s as a usage error", async (_case, files, paths) => {
    const error: unknown = await analyze(files, paths, ["x/**"]).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(UsageError);
    expect(error).toMatchObject({ message: expect.stringContaining(LINT.noFiles("")) as string });
  });

  it.each([
    ["throws when loaded", { "eslint.config.mjs": 'throw new Error("broken");\n' }],
    ["has a syntax error", { "eslint.config.mjs": "export default [\n" }],
    ["has an unknown severity", eslintConfig(`{ rules: { "no-var": "loud" } }`)],
    [
      "is only invalid for some files",
      eslintConfig(`{ files: ["**/*.ts"], rules: { "no-var": "loud" } }`),
    ],
  ])("rejects a config that %s as a usage error", async (_case, config) => {
    const error: unknown = await analyze({ "a.spec.ts": WAIT, ...config }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(UsageError);
    expect(error).toMatchObject({
      message: expect.stringContaining(LINT.invalidEslintConfig("")) as string,
    });
  });

  it("rejects an invalid rule option as a usage error", async () => {
    const option = `{ rules: { "atium/max-test-size": ["warn", { maxActions: -1 }] } }`;
    const config = eslintConfig("...atium.configs.recommended", option);

    const run = analyze({ "a.spec.ts": WAIT, ...config });

    await expectUsageError(run, LINT.invalidEslintConfig(""));
  });

  it("rejects an invalid settings.atium with CONFIG_INVALID", async () => {
    const settings = `{ settings: { atium: { i18n: "yes" } } }`;
    const config = eslintConfig("...atium.configs.recommended", settings);

    const run = analyze({ "a.spec.ts": WAIT, ...config });

    await expect(run).rejects.toMatchObject({ name: "AtiumError", code: "CONFIG_INVALID" });
  });

  it("keeps the error of the config as the cause", async () => {
    const run = analyze({ "a.spec.ts": WAIT, "eslint.config.mjs": 'throw new Error("broken");' });

    await expect(run).rejects.toMatchObject({ cause: { message: "broken" } });
  });

  it("leaves out the files that a symlink takes outside the working directory", async () => {
    // A junction, which Windows creates without privileges.
    await symlink(other(), path.join(cwd(), "link"), "junction");
    await writeFile(path.join(other(), "out.spec.ts"), WAIT);

    const run = await analyze({ "a.spec.ts": WAIT }, ["a.spec.ts", "link"]);

    expect(Object.keys(reported(run))).toEqual(["a.spec.ts"]);
    expect(run.outside).toEqual(["link/out.spec.ts"]);
  });

  it("passes the error of a rule on as it is, being internal", async () => {
    const rule = `{ create: () => { throw new TypeError("boom"); } }`;
    const config = eslintConfig(
      `{ plugins: { atium: { rules: { "no-hard-wait": ${rule} } } },
        rules: { "atium/no-hard-wait": "error" } }`,
    );

    const error: unknown = await analyze({ "a.spec.js": WAIT, ...config }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(TypeError);
    expect(error).toMatchObject({ message: expect.stringContaining("boom") as string });
  });
});
