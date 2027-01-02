import type { AnalysisResult, Finding } from "@atium/core";
import { runAnalyzers } from "@atium/core";
import { lintFingerprint } from "@atium/core/pure";
import { FakeLogger, ManualScheduler } from "@atium/core/testing";
import { describe, expect, it } from "vitest";
import { aSuite, aSuiteFile } from "../test/suite-builder.js";
import { createLintCrossfileAnalyzer } from "./analyzer.js";
import { LintCrossfileConfigSchema } from "./config.js";

const cartTest = ["cart", "pays"];

/** "#pay" in 3 files, one of them with uses in a test, a describe and the module. */
const index = aSuite()
  .withFile(
    aSuiteFile("tests/cart.spec.ts")
      .withDescribe(["cart"], [1, 10])
      .withTest(cartTest, [2, 6])
      .withLocator("#pay", { location: { line: 3, column: 5 }, testTitlePath: cartTest })
      .withLocator("#pay", { location: { line: 4, column: 5 }, testTitlePath: cartTest })
      .withLocator("#pay", { location: { line: 8, column: 5 } })
      .withLocator("#pay", { location: { line: 12, column: 1 } }),
  )
  .withFile(aSuiteFile("tests/home.spec.ts").withLocator("#pay").withLocator("#menu"))
  .withFile(aSuiteFile("tests/menu.spec.ts").withLocator("#menu").withLocator("#pay"))
  .withFile(aSuiteFile("tests/user.spec.ts").withLocator("#menu"))
  .build();

async function run(
  config?: unknown,
): Promise<{ readonly result: AnalysisResult; readonly logger: FakeLogger }> {
  const logger = new FakeLogger();
  const result = await runAnalyzers([createLintCrossfileAnalyzer({ index })], {
    configs: config === undefined ? {} : { "lint-crossfile": config },
    project: { root: "/repo" },
    logger,
    scheduler: new ManualScheduler(),
  });
  return { result, logger };
}

/** The findings of E2E007 only: the other rules of the analyzer have their own tests. */
function repeatedSelectors(findings: readonly Finding[]): readonly Finding[] {
  return findings.filter((finding) => finding.ruleId === "E2E007");
}

function deepFreeze(value: unknown): void {
  if (typeof value === "object" && value !== null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
}

describe("createLintCrossfileAnalyzer", () => {
  it("AC-2: is a static analyzer that requires no capability", () => {
    expect(createLintCrossfileAnalyzer({ index })).toMatchObject({
      id: "lint-crossfile",
      kind: "static",
      requires: [],
    });
  });

  // Catalogue: 03-linter.md §11.8. Fingerprint: §11.5.
  it("AC-2: gives the orchestrator valid findings with the values of the catalogue", async () => {
    const { result, logger } = await run();

    const inCart = repeatedSelectors(result.findings).filter(
      (finding) => finding.location?.file === "tests/cart.spec.ts",
    );
    const expected = [
      { line: 3, column: 5, titlePath: cartTest, occurrence: 0 },
      { line: 4, column: 5, titlePath: cartTest, occurrence: 1 },
      { line: 8, column: 5, titlePath: ["cart"], occurrence: 0 },
      { line: 12, column: 1, titlePath: [], occurrence: 0 },
    ].map(({ line, column, titlePath, occurrence }) => ({
      fingerprint: lintFingerprint({
        ruleId: "E2E007",
        file: "tests/cart.spec.ts",
        titlePath,
        nodeCode: 'page.locator("#pay")',
        occurrence,
      }),
      analyzer: "lint-crossfile",
      ruleId: "E2E007",
      severity: "warning",
      category: "selectors",
      source: "rule",
      confidence: "high",
      message:
        "This selector is repeated in 3 files outside Page Objects (3 or more are reported), so a change to the page means editing all of them. Move it to a Page Object or a shared helper.",
      location: { file: "tests/cart.spec.ts", line, column },
      docsUrl: "https://github.com/CaDelTo/atium/blob/main/docs/rules/e2e007.md",
    }));
    expect(inCart).toEqual(expected);
    expect(result.skipped).toEqual([]);
    expect(logger.entries).toEqual([]);
  });

  it.each([
    ["the rule off", { rules: { E2E007: "off" } }],
    ["a higher minFiles", { options: { E2E007: { minFiles: 4 } } }],
  ])("AC-2: reports no repeated selector with %s", async (_name, config) => {
    const { result } = await run(config);

    expect(repeatedSelectors(result.findings)).toEqual([]);
    expect(result.skipped).toEqual([]);
  });

  it.each([
    ["the code of a rule that does not exist", "E2E999", { rules: { E2E999: "on" } }],
    ["a switch that is not on or off", "E2E007", { rules: { E2E007: "error" } }],
    ["a misspelled option", "minFile", { options: { E2E007: { minFile: 4 } } }],
    ["minFiles under 2", "minFiles", { options: { E2E007: { minFiles: 1 } } }],
    ["minFiles that is not an integer", "minFiles", { options: { E2E007: { minFiles: 2.5 } } }],
  ])("AC-2: is skipped, with an error that names the key, for %s", async (_name, key, config) => {
    const { result, logger } = await run(config);

    const message: unknown = expect.stringMatching(
      new RegExp(`^Config section analyzers\\."lint-crossfile" is invalid: .*\\b${key}\\b`, "u"),
    );
    const error: unknown = expect.objectContaining({ code: "CONFIG_INVALID", message });
    expect(result).toEqual({
      findings: [],
      skipped: [{ analyzer: "lint-crossfile", reason: { kind: "invalid-config", error } }],
    });
    expect(logger.entries).toEqual([
      {
        level: "warn",
        message: expect.any(String) as unknown,
        context: { analyzer: "lint-crossfile", error },
      },
    ]);
  });

  // Calls `analyze` directly: `runAnalyzers` sorts the findings.
  it("AC-3: gives the same findings in the same order for the same index, without changing it", async () => {
    deepFreeze(index);
    const analyzer = createLintCrossfileAnalyzer({ index });
    const context = {
      config: LintCrossfileConfigSchema.parse({}),
      project: { root: "/repo" },
      logger: new FakeLogger(),
      signal: new AbortController().signal,
    };

    const first = await analyzer.analyze(context);
    const second = await analyzer.analyze(context);

    // 6 uses of "#pay" and 3 of "#menu".
    expect(repeatedSelectors(first)).toHaveLength(9);
    expect(second).toEqual(first);
  });
});
