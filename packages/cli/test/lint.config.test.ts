import { HEAVY_TEST_TIMEOUT_MS } from "@atium/core/testing";
import { describe, expect, it } from "vitest";
import { LINT } from "../src/messages.js";
import { eslintConfig, findingsOf, useLintProject } from "./lint-project.js";
import type { LintRun, ProjectFiles } from "./lint-project.js";

// Expected values come from 03-linter.md §11.1, §11.8 and §11.10, and
// 18-cli-config.md §26.2 and §26.3.

const { lint } = useLintProject();

const WAIT = "page.waitForTimeout(1);\n";
const SUITE: ProjectFiles = { "tests/a.spec.ts": WAIT };
const NOTHING_TO_ANALYZE = LINT.noFiles("");
const INVALID_ESLINT_CONFIG = LINT.invalidEslintConfig("");

/** An Atium config with this `lint` section. */
function lintSection(section: { include?: string[]; exclude?: string[] }): ProjectFiles {
  return { "atium.config.json": JSON.stringify({ lint: section }) };
}

/** An ESLint config with a preset and, after it, another config. */
function presetAnd(preset: "recommended" | "strict", config: string): ProjectFiles {
  return eslintConfig(`[...atium.configs.${preset}, ${config}]`);
}

describe("the files atium lint analyzes", () => {
  it.each([
    ["lint.exclude with a directory", { include: ["tests"], exclude: ["tests/x"] }, []],
    ["lint.exclude with ./", { include: ["tests"], exclude: ["./tests/x"] }, []],
    ["lint.exclude with a glob", { include: ["tests"], exclude: ["**/x/**"] }, []],
    ["the arguments over lint.include", { include: ["e2e"] }, ["tests/b.spec.ts"]],
  ])(
    "follow %s",
    async (_case, section, paths) => {
      const suite = { "e2e/c.spec.ts": WAIT, "tests/b.spec.ts": WAIT, "tests/x/a.spec.ts": WAIT };
      const files = { ...suite, ...lintSection(section) };

      const { stdout } = await lint({ files, argv: [...paths, "--format", "json"] });

      expect(findingsOf(stdout)).toMatchObject([{ location: { file: "tests/b.spec.ts" } }]);
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it(
    "do not include an ignored file given by name, with a warning and code 0",
    async () => {
      const files = { ...SUITE, ...lintSection({ exclude: ["tests"] }) };

      const { code, stderr } = await lint({ files, argv: ["tests/a.spec.ts"] });

      expect(stderr).toContain(LINT.ignoredFile('"tests/a.spec.ts"'));
      expect(code).toBe(0);
    },
    HEAVY_TEST_TIMEOUT_MS,
  );
});

describe("atium lint exits with 2, without a report,", () => {
  const ignored = { ...SUITE, ...lintSection({ exclude: ["tests/**"] }) };
  const noInclude = { ...SUITE, ...lintSection({ include: [] }) };
  const broken = { ...SUITE, "eslint.config.mjs": 'throw new Error("broken");\n' };
  const badOption = '{ rules: { "atium/max-test-size": ["warn", { maxActions: -1 }] } }';
  const badSettings = '{ settings: { atium: { i18n: "yes" } } }';

  it.each<[string, LintRun, string]>([
    ["a missing path", { files: SUITE, argv: ["tests", "missing.spec.ts"] }, NOTHING_TO_ANALYZE],
    ["a glob without matches", { files: SUITE, argv: ["tests", "x/*.ts"] }, NOTHING_TO_ANALYZE],
    ["a directory that is all ignored", { files: ignored, argv: ["tests"] }, NOTHING_TO_ANALYZE],
    ["a project without files to analyze", { files: { "README.md": "" } }, NOTHING_TO_ANALYZE],
    ["a path outside it", { files: SUITE, argv: ["../other"] }, LINT.outside('"../other"')],
    ["an empty lint.include", { files: noInclude }, '"lint.include"'],
    ["an ESLint config that throws", { files: broken }, INVALID_ESLINT_CONFIG],
    [
      "an invalid rule option",
      { files: { ...SUITE, ...presetAnd("recommended", badOption) } },
      INVALID_ESLINT_CONFIG,
    ],
    [
      "an invalid settings.atium",
      { files: { ...SUITE, ...presetAnd("recommended", badSettings) } },
      "Invalid settings in the ESLint config",
    ],
  ])(
    "for %s",
    async (_case, lintRun, message) => {
      const { code, stdout, stderr } = await lint(lintRun);

      expect(stderr).toContain(message);
      expect(stdout).toBe("");
      expect(code).toBe(2);
    },
    HEAVY_TEST_TIMEOUT_MS,
  );
});

describe("atium lint with the ESLint config of the project", () => {
  const onlyMessage = "`.only` runs only this test and silently skips the rest of the suite.";
  const bothOnlyRules = '{ rules: { "playwright/no-focused-test": "error" } }';
  const asErrors = `{ rules: {
    "atium/no-hard-wait": "error", "atium/max-test-size": ["error", { maxActions: 0 }],
  } }`;

  it.each([
    [
      "uses it instead of the internal preset",
      { ...SUITE, ...presetAnd("recommended", '{ rules: { "atium/no-hard-wait": "off" } }') },
      { code: 0, findings: [] },
    ],
    [
      "keeps only its own finding when an equivalent rule reports the same",
      { "a.spec.ts": 'test.only("adds", () => {});\n', ...presetAnd("strict", bothOnlyRules) },
      { code: 1, findings: [{ ruleId: "E2E010", message: onlyMessage }] },
    ],
    [
      "takes the severity from the catalogue, so warnings and infos exit with 0",
      {
        "a.spec.ts": `test("opens", async ({ page }) => {
          await page.goto("/");
          await page.waitForTimeout(1);
          await expect(page).toHaveURL("/");
        });`,
        ...presetAnd("recommended", asErrors),
      },
      { code: 0, findings: [{ severity: "info" }, { severity: "warning" }] },
    ],
    [
      "respects eslint-disable",
      {
        "a.spec.ts": `// eslint-disable-next-line atium/no-hard-wait\n${WAIT}`,
        ...presetAnd("recommended", "{}"),
      },
      { code: 0, findings: [] },
    ],
  ])(
    "%s",
    async (_case, files, expected) => {
      const { code, stdout } = await lint({ files, argv: ["--format", "json"] });

      expect(findingsOf(stdout)).toMatchObject(expected.findings);
      expect(code).toBe(expected.code);
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it.each([
    ["there is no ESLint config", {}, LINT.noEslintConfig],
    [
      "it turns on no rule of Atium, and ignores the other rules",
      eslintConfig('[{ rules: { "no-var": "error" } }]'),
      LINT.noAtiumRules,
    ],
  ])(
    "warns when %s",
    async (_case, config, warning) => {
      const files = { ...config, "tests/a.spec.js": "var total = 1;\n" };

      const stderr = `atium:cli warn ${warning}\n`;
      expect(await lint({ files })).toEqual({ code: 0, stdout: "No findings.\n", stderr });
    },
    HEAVY_TEST_TIMEOUT_MS,
  );
});
