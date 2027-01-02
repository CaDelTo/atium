import { symlink, writeFile } from "node:fs/promises";
import * as path from "node:path";
import { lintFingerprint } from "@atium/core";
import { HEAVY_TEST_TIMEOUT_MS } from "@atium/core/testing";
import { describe, expect, it } from "vitest";
import { ERRORS, LINT } from "../src/messages.js";
import { eslintConfig, findingsOf, useLintProject } from "./lint-project.js";
import { useTempDir } from "./temp-dir.js";

// Expected values come from 03-linter.md §11.5 and §11.10, and 18-cli-config.md §26.1 and §26.2.

const { cwd, lint } = useLintProject();
const other = useTempDir("atium-lint-outside-");

const FILE = "tests/a.spec.ts";
const WAIT = "page.waitForTimeout(1);\n";
const JSON_FORMAT = ["--format", "json"];

describe("atium lint at the edges", { timeout: HEAVY_TEST_TIMEOUT_MS }, () => {
  it("analyzes functions with parameters with the default parser of ESLint", async () => {
    const config = '[{ plugins: { atium }, rules: { "atium/no-hard-wait": "warn" } }]';
    const spec = `test("pays", async ({ page }) => {\n  await ${WAIT}});\n`;
    const files = { ...eslintConfig(config), "tests/a.spec.js": spec };

    const { stdout, stderr } = await lint({ files, argv: ["tests", ...JSON_FORMAT] });

    expect(stderr).toBe("");
    expect(findingsOf(stdout)).toMatchObject([{ ruleId: "E2E001" }]);
  });

  it("fingerprints a finding of a hook with the titles of its describes", async () => {
    const spec = `test.describe("café 🚀", () => {\n  test.beforeEach(async () => {\n    ${WAIT}  });\n});\n`;

    const { stdout } = await lint({ files: { [FILE]: spec }, argv: JSON_FORMAT });

    const nodeCode = "page.waitForTimeout(1)";
    const parts = { ruleId: "E2E001", file: FILE, nodeCode, occurrence: 0 };
    const fingerprint = lintFingerprint({ ...parts, titlePath: ["café 🚀"] });
    expect(findingsOf(stdout)).toMatchObject([{ fingerprint }]);
  });

  it("reports once a file given by its absolute path and by its relative one", async () => {
    const argv = [path.join(cwd(), FILE), `./${FILE}`, ...JSON_FORMAT];

    const { stdout } = await lint({ files: { [FILE]: WAIT }, argv });

    expect(findingsOf(stdout)).toMatchObject([{ location: { file: FILE } }]);
  });

  it("warns about the files that a symlink takes outside the working directory", async () => {
    await writeFile(path.join(other(), "a.spec.ts"), WAIT);
    await symlink(other(), path.join(cwd(), "link"), "junction");

    const { stdout, stderr } = await lint({ files: {}, argv: ["link"] });

    expect(stderr).toContain(LINT.outsideFiles(1, '"link/a.spec.ts"'));
    expect(stdout).toBe("No findings.\n");
  });

  it("rejects an empty path with code 2", async () => {
    const { code, stderr } = await lint({ files: { [FILE]: WAIT }, argv: [""] });

    expect(stderr).toContain(LINT.noFiles(LINT.emptyPath));
    expect(code).toBe(2);
  });

  it.each([
    [0, []],
    [3, ["--strict"]],
  ])("exits with %i when --output cannot be written", async (expected, strict) => {
    const argv = ["--output", "tests", ...strict];

    const { code, stdout, stderr } = await lint({ files: { [FILE]: WAIT }, argv });

    expect(stderr).toContain(ERRORS.internal("atium lint", strict.length > 0));
    expect(stdout).toBe("");
    expect(code).toBe(expected);
  });

  it("rejects an empty --output with code 2, before analyzing", async () => {
    const { code, stderr } = await lint({ files: {}, argv: ["--output", ""] });

    expect(stderr).toContain(LINT.emptyOutput);
    expect(code).toBe(2);
  });

  it.each([
    ["an unexpected token", 'const password "hunter2";\n'],
    ["an invalid regular expression", "const password = /(hunter2/;\n"],
  ])("does not quote the code of a file with %s", async (_case, code) => {
    const files = { ...eslintConfig("[{}]"), "a.js": code };

    const { stderr } = await lint({ files, argv: ["a.js"] });

    expect(stderr).toContain(LINT.notParsed('"a.js"', 1, LINT.notParsedReason));
    expect(stderr).not.toContain("hunter2");
  });

  it("warns about a file given by name that the ESLint config does not cover", async () => {
    const files = { ...eslintConfig('[{ files: ["src/**"] }]'), [FILE]: WAIT };

    const { code, stderr } = await lint({ files, argv: [FILE] });

    expect(stderr).toContain(LINT.ignoredFile(`"${FILE}"`));
    expect(code).toBe(0);
  });
});
