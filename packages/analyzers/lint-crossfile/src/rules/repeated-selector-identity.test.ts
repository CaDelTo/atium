import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FakeLogger } from "@atium/core/testing";
import { buildSuiteIndex } from "@atium/suite-index";
import { describe, expect, it } from "vitest";
import { aSuite, aSuiteFile } from "../../test/suite-builder.js";
import { LintCrossfileConfigSchema } from "../config.js";
import { repeatedSelector } from "./repeated-selector.js";

const DEMO = join(import.meta.dirname, "../../../../../examples/playwright-demo");
const config = LintCrossfileConfigSchema.parse({});
const byName = (a: string, b: string): number => a.localeCompare(b);
type Listed = Readonly<{ ruleId: string; file: string; line: number }>;
// 03-linter.md §11.4, "E2E007, selector repetido".
describe("E2E007, what makes two uses the same selector", () => {
  it("is the text, whatever the method and the framework", () => {
    const suite = aSuite()
      .withFile(aSuiteFile("a.spec.ts").withLocator("#pay"))
      .withFile(aSuiteFile("b.spec.ts").withLocator("#pay", { method: "$" }))
      .withFile(aSuiteFile("c.cy.ts").withLocator("#pay", { method: "get", framework: "cypress" }));

    expect(repeatedSelector.check(suite.build(), config)).toHaveLength(3);
  });

  it("counts a Playwright selector that starts with @, which is not a Cypress alias", () => {
    const suite = ["a.spec.ts", "b.spec.ts", "c.spec.ts"].reduce(
      (builder, path) => builder.withFile(aSuiteFile(path).withLocator("@user")),
      aSuite(),
    );

    expect(repeatedSelector.check(suite.build(), config)).toHaveLength(3);
  });

  it("finds in the Playwright demo the uses its expected findings list", async () => {
    const logger = new FakeLogger();
    const settings = { assertFunctionNames: [], i18n: false, pageObjectDirs: ["tests/pages/**"] };
    const options = { root: DEMO, include: ["tests"], exclude: [], logger };
    const index = await buildSuiteIndex({ ...options, settingsOf: () => settings });
    const json = readFileSync(join(DEMO, "expected-findings.json"), "utf8");
    const { findings } = JSON.parse(json) as { findings: readonly Listed[] };
    const found = repeatedSelector
      .check(index, config)
      .map(({ file, location }) => `${file.path}:${String(location.line)}`);
    const expected = findings
      .filter((finding) => finding.ruleId === "E2E007")
      .map(({ file, line }) => `${file}:${String(line)}`);
    expect(found.toSorted(byName)).toEqual(expected.toSorted(byName));
    expect(logger.entries).toEqual([]);
  });
});
