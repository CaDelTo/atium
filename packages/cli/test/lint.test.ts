import { readFile } from "node:fs/promises";
import * as path from "node:path";
import { lintFingerprint } from "@atium/core";
import { HEAVY_TEST_TIMEOUT_MS } from "@atium/core/testing";
import { describe, expect, it } from "vitest";
import packageJson from "../package.json" with { type: "json" };
import { ERRORS, LINT } from "../src/messages.js";
import { findingsOf, useLintProject } from "./lint-project.js";
import type { ProjectFiles } from "./lint-project.js";

// Expected values come from 03-linter.md §11.2, §11.5, §11.6, §11.8 and §11.10,
// and 18-cli-config.md §26.2. The golden files are written by hand from them;
// never regenerate them with --update.

const { cwd, lint } = useLintProject();

const FILE = "tests/checkout.spec.ts";
const SUITE: ProjectFiles = {
  [FILE]: `import { expect, test } from "@playwright/test";

test.describe("checkout", () => {
  test("pays", async ({ page }) => {
    await page.goto("/checkout");
    await page.waitForTimeout(5000);
    await expect(page.getByText("Paid")).toBeVisible();
  });
});

test.only("empty cart", async ({ page }) => {
  await expect(page.getByText("Empty")).toBeVisible();
});
`,
};

const asIs = (text: string) => text;
/** The JSON golden files are compact; the reporters indent with 2 spaces. */
const indented = (text: string) => `${JSON.stringify(JSON.parse(text), null, 2)}\n`;

function fingerprint(ruleId: string, titlePath: string[], nodeCode: string): string {
  return lintFingerprint({ ruleId, file: FILE, titlePath, nodeCode, occurrence: 0 });
}

async function golden(format: string): Promise<string> {
  const file = path.join(import.meta.dirname, `golden/lint.${format}.golden`);
  const text = await readFile(file, "utf8");
  const hardWait = fingerprint("E2E001", ["checkout", "pays"], "page.waitForTimeout(5000)");
  return text
    .replaceAll("<version>", packageJson.version)
    .replaceAll("<E2E001>", hardWait)
    .replaceAll("<E2E010>", fingerprint("E2E010", ["empty cart"], "only"));
}

/** A config whose `atium/no-hard-wait` is another rule, with the `create` given. */
function fakeRule(create: string): ProjectFiles {
  const rule = `{ meta: { hasSuggestions: true }, create: ${create} }`;
  return {
    "eslint.config.mjs": `export default [{
      plugins: { atium: { rules: { "no-hard-wait": ${rule} } } },
      rules: { "atium/no-hard-wait": "error" },
    }];`,
    "tests/a.spec.js": 'login("Bearer abc123");\n',
  };
}

describe("atium lint", () => {
  it(
    'AC-1: writes "No findings." and exits with 0 on a clean suite',
    async () => {
      const files = { "a.spec.ts": 'test("adds", () => {\n  expect(1 + 1).toBe(2);\n});\n' };

      expect(await lint({ files })).toMatchObject({ code: 0, stdout: "No findings.\n" });
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it.each([
    ["console", [], asIs],
    ["json", ["--format", "json"], indented],
    ["sarif", ["--format", "sarif"], indented],
  ])(
    "AC-1: writes the findings as %s",
    async (format, argv, layout) => {
      const { code, stdout } = await lint({ files: SUITE, argv });

      expect(stdout).toBe(layout(await golden(format)));
      expect(code).toBe(1);
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it.each([
    ["a new directory", "reports/lint.txt"],
    ["a file that exists", "old.txt"],
  ])(
    "AC-1: writes the report to --output in %s, without color, and nothing to stdout",
    async (_case, output) => {
      const files = { ...SUITE, "old.txt": "an older and longer report\n".repeat(200) };

      const { code, stdout } = await lint({ files, argv: ["--output", output], isTTY: true });

      expect(code).toBe(1);
      expect(stdout).toBe("");
      expect(await readFile(path.join(cwd(), output), "utf8")).toBe(await golden("console"));
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it(
    "colors the report on a terminal",
    async () => {
      const { stdout } = await lint({ files: SUITE, isTTY: true });

      expect(stdout).toContain("\u001b[31mE2E010 error\u001b[39m");
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it("AC-1: rejects an unknown --format with code 2", async () => {
    const { code, stdout, stderr } = await lint({ files: SUITE, argv: ["--format", "html"] });

    expect(stderr).toContain(LINT.unsupportedFormat('"html"'));
    expect(stderr).toContain(LINT.formatHint);
    expect(stdout).toBe("");
    expect(code).toBe(2);
  });

  it(
    "AC-1: warns about a file with a syntax error and reports the others",
    async () => {
      const files = {
        "tests/a.spec.ts": "page.waitForTimeout(1);\n",
        "tests/broken.spec.ts": "const = 1;\n",
      };

      const { code, stdout, stderr } = await lint({ files, argv: ["--format", "json"] });

      expect(stderr).toContain(LINT.notParsed('"tests/broken.spec.ts"', 1, ""));
      expect(findingsOf(stdout)).toMatchObject([{ location: { file: "tests/a.spec.ts" } }]);
      expect(code).toBe(0);
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it.each([
    ["0 and a warning", [], { code: 0, strict: false }],
    ["3 with --strict", ["--strict"], { code: 3, strict: true }],
  ])(
    "AC-3: an internal error exits with %s",
    async (_case, argv, expected) => {
      const files = fakeRule('() => { throw new Error("the rule exploded"); }');

      const { code, stderr } = await lint({ files, argv });

      expect(stderr).toContain("the rule exploded");
      expect(stderr).toContain(ERRORS.internal("atium lint", expected.strict));
      expect(code).toBe(expected.code);
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it(
    "suggests the code of an autofix, without its indentation",
    async () => {
      const files = { [FILE]: '  expect(await page.getByText("Paid").isVisible()).toBe(true);\n' };

      const { stdout } = await lint({ files, argv: ["--format", "json"] });

      const description = 'await expect(page.getByText("Paid")).toBeVisible();';
      expect(findingsOf(stdout)).toMatchObject([{ ruleId: "E2E009", suggestion: { description } }]);
    },
    HEAVY_TEST_TIMEOUT_MS,
  );
});

describe("atium lint with secrets in the code", () => {
  it.each([
    ["reported", "", 1],
    ["silenced", " // eslint-disable-line atium/no-hardcoded-secret", 0],
  ])(
    "shows no code of a line with a %s secret, whatever the rule",
    async (_case, comment, expected) => {
      const secret = ["Xk9#mQ2$", "vL7pR4wZ"].join("");
      const line = `page.fill("#password", "${secret}"); page.waitForTimeout(1);${comment}\n`;

      const { code, stdout } = await lint({ files: { [FILE]: line } });

      expect(stdout).toContain("E2E001 warning");
      expect(stdout).not.toContain(secret);
      expect(stdout).not.toContain("waitForTimeout");
      expect(stdout).not.toContain("Suggestion:");
      expect(code).toBe(expected);
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  // 20-security-privacy.md §28.1: a list given in `redact` replaces its default.
  describe.each([
    ["the default patterns", {}, "Bearer [REDACTED]"],
    ["only the patterns of the config", { redact: { patterns: ["jwt"] } }, "Bearer abc123"],
  ])("redacts with %s", (_case, config, shown) => {
    const atiumConfig = { "atium.config.json": JSON.stringify(config) };

    it(
      "the message and the suggestion",
      async () => {
        const files = fakeRule(`(context) => ({
          Program: (node) => context.report({ node, message: "Bearer abc123", suggest: [
            { desc: "Log in", fix: (fixer) => fixer.insertTextAfter(node, " // ok") },
          ] }),
        })`);

        const argv = ["tests", "--format", "json"];
        const { stdout } = await lint({ files: { ...files, ...atiumConfig }, argv });

        const suggestion = { description: `login("${shown}"); // ok` };
        expect(findingsOf(stdout)).toMatchObject([{ message: shown, suggestion }]);
      },
      HEAVY_TEST_TIMEOUT_MS,
    );

    it(
      "an internal error",
      async () => {
        const files = fakeRule('() => { throw new Error("Bearer abc123"); }');

        const { stderr } = await lint({ files: { ...files, ...atiumConfig } });

        expect(stderr).toContain(shown);
      },
      HEAVY_TEST_TIMEOUT_MS,
    );
  });
});
