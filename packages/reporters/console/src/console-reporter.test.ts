import { AtiumError, createRedactor, RedactConfigSchema } from "@atium/core";
import type { Report } from "@atium/core";
import { aFinding, aReport } from "@atium/core/testing";
import { describe, expect, it } from "vitest";
import { createConsoleReporter } from "./console-reporter.js";
import type { ConsoleReporterOptions } from "./console-reporter.js";

// Expected values come from 03-linter.md §11.2. The golden files are written by
// hand from it; never regenerate them with --update.

const redactor = createRedactor(RedactConfigSchema.parse({}));

const render = (report: Report, options: Partial<ConsoleReporterOptions> = {}) =>
  createConsoleReporter({ env: {}, isTTY: false, redactor, ...options }).render(report);

/** Blocks are separated by a blank line, and the output ends with a line feed. */
const blocks = (...parts: string[]) => `${parts.join("\n\n")}\n`;

const hardWait = { id: "E2E001", name: "no-hard-wait", shortDescription: "Hard wait detected" };

/** An E2E001 warning without location. */
const finding = aFinding().with({ message: "Message." });
const findingAtLine1 = finding.with({ location: { file: "a.spec.ts", line: 1 } });
const oneWarning = "1 finding: 0 errors, 1 warning, 0 info.";

/** The example of §11.2. */
const exampleReport = aReport()
  .withFinding(
    aFinding().with({
      location: { file: "login.spec.ts", line: 42 },
      message:
        "Fixed waits slow down the suite and cause flakiness when the app is slower than expected.",
      suggestion: { description: 'await expect(page.getByRole("TODO")).toBeVisible()' },
      docsUrl: "https://github.com/CaDelTo/atium/blob/main/docs/rules/e2e001.md",
    }),
  )
  .withFinding(finding.with({ location: { file: "login.spec.ts", line: 50 } }), "unchanged")
  .withFinding(finding.with({ location: { file: "cart.spec.ts", line: 1 } }), "unchanged")
  .withFinding(finding.with({ location: { file: "cart.spec.ts", line: 2 } }), "unchanged")
  .withFinding(finding, "unchanged")
  .withRule(hardWait)
  .withSkipped({
    analyzer: "selectors",
    reason: { kind: "timeout", error: new AtiumError("ANALYZER_TIMEOUT", "Too slow.") },
  })
  .withSkipped({
    analyzer: "lint-crossfile",
    reason: { kind: "missing-capabilities", missing: ["history", "network"] },
  })
  .build();

/** Every severity, with and without line, location, descriptor, suggestion and docs. */
const severalFiles = aReport()
  .withFinding(
    aFinding().with({
      ruleId: "GAP002",
      severity: "info",
      message: "No test covers the refund flow.",
    }),
  )
  .withFinding(
    aFinding().with({
      ruleId: "E2E005",
      severity: "info",
      message: "The test has 26 actions.",
      location: { file: "tests/login.spec.ts" },
    }),
  )
  .withFinding(
    aFinding().with({
      ruleId: "E2E010",
      severity: "error",
      message: "Only this test runs.",
      location: { file: "tests/cart.spec.ts", line: 21 },
      docsUrl: "https://example.com/rules/e2e010",
    }),
  )
  .withFinding(
    aFinding().with({
      message: "Fixed waits slow down the suite.",
      location: { file: "tests/cart.spec.ts", line: 7, column: 3 },
      suggestion: {
        description: "Wait for the total to be visible.",
        diff: '-await page.waitForTimeout(500);\n\n+await expect(page.getByText("Total")).toBeVisible();\n',
      },
    }),
  )
  .withRule({ ...hardWait, docsUrl: "https://example.com/rules/e2e001" })
  .withRule({ id: "E2E005", name: "no-large-test", shortDescription: "Test too large" })
  .withRule({ id: "E2E010", name: "no-focused-test", shortDescription: "Focused test" })
  .build();

const snippets = new Map([["E2E001", "await page.waitForTimeout(500)"]]);
const readSnippet: ConsoleReporterOptions["readSnippet"] = ({ ruleId }) => snippets.get(ruleId);

describe("createConsoleReporter", () => {
  it("has the id that --format console selects", () => {
    expect(createConsoleReporter({ env: {}, isTTY: false, redactor }).id).toBe("console");
  });

  describe("golden files", () => {
    it("AC-1: renders an empty report", async () => {
      const output = await render(aReport().build());

      await expect(output).toMatchFileSnapshot("../test/golden/empty.golden");
    });

    it("AC-1: renders a finding with a suggestion", async () => {
      const output = await render(exampleReport, {
        readSnippet: () => "await page.waitForTimeout(5000)",
      });

      await expect(output).toMatchFileSnapshot("../test/golden/suggestion.golden");
    });

    it("AC-1: groups the findings of several files", async () => {
      const output = await render(severalFiles, { readSnippet });

      await expect(output).toMatchFileSnapshot("../test/golden/several-files.golden");
    });

    it.each([
      ["on a terminal", {}],
      ["on a terminal with an empty NO_COLOR", { NO_COLOR: "" }],
    ])("AC-1: colors the output %s", async (_case, env) => {
      const output = await render(severalFiles, { env, isTTY: true, readSnippet });

      // The golden file shows each ESC as \u001b, so the codes can be read in a diff.
      const visible = String(output).replaceAll("\u001b", "\\u001b");
      await expect(visible).toMatchFileSnapshot("../test/golden/several-files-color.golden");
    });

    it.each([
      ["with NO_COLOR", { env: { NO_COLOR: "0" }, isTTY: true }],
      ["outside a terminal", { env: { FORCE_COLOR: "1" }, isTTY: false }],
    ])("AC-1: writes no color codes %s", async (_case, options) => {
      const output = await render(severalFiles, { ...options, readSnippet });

      await expect(output).toMatchFileSnapshot("../test/golden/several-files.golden");
    });
  });

  describe("control characters", () => {
    it("AC-2: escapes control characters in the message", async () => {
      const message = "a\u001b[31mb\rc\td\r\ne";

      const output = await render(aReport().withFinding(finding.with({ message })).build());

      expect(output).toBe(
        blocks("(no file)", "E2E001 warning", "a\\u001b[31mb\\u000dc\td\ne", oneWarning),
      );
    });

    const unsafe = "a\u001b\r\nb";
    const url = `https://example.com/${unsafe}`;

    it.each([
      [
        "code",
        aReport().withFinding(findingAtLine1.with({ ruleId: unsafe })),
        `\n\na\\u001b\\u000ab warning${" ".repeat(28)}a.spec.ts:1\n\n`,
      ],
      [
        "title",
        aReport()
          .withFinding(finding)
          .withRule({ ...hardWait, shortDescription: unsafe }),
        "\n\nE2E001 warning a\\u001b\\u000ab\n\n",
      ],
      [
        "path",
        aReport().withFinding(finding.with({ location: { file: unsafe, line: 1 } })),
        `a\\u001b\\u000ab\n\nE2E001 warning${" ".repeat(36)}a\\u001b\\u000ab:1\n\n`,
      ],
      [
        "suggestion",
        aReport().withFinding(finding.with({ suggestion: { description: unsafe, diff: unsafe } })),
        "\n\nSuggestion:\n  a\\u001b\n  b\n  a\\u001b\n  b\n\n",
      ],
      [
        "URL of the finding",
        aReport().withFinding(finding.with({ docsUrl: url })),
        "\n\nDocs: https://example.com/a\\u001b\\u000ab\n\n",
      ],
      [
        "URL of the rule",
        aReport()
          .withFinding(finding)
          .withRule({ ...hardWait, docsUrl: url }),
        "\n\nDocs: https://example.com/a\\u001b\\u000ab\n\n",
      ],
      [
        "name of a skipped analyzer",
        aReport().withSkipped({ analyzer: unsafe, reason: { kind: "duplicate-id" } }),
        "\n\nSkipped a\\u001b\\u000ab: duplicate id\n",
      ],
    ])("AC-2: escapes control characters in the %s", async (_field, report, expected) => {
      const output = await render(report.build());

      expect(output).toContain(expected);
      expect(output).not.toContain("\u001b");
    });

    it("AC-2: escapes control characters in the snippet", async () => {
      const output = await render(aReport().withFinding(finding).build(), {
        readSnippet: () => "a\u001b[31mb",
      });

      expect(output).toBe(
        blocks("(no file)", "E2E001 warning", "  a\\u001b[31mb", "Message.", oneWarning),
      );
    });
  });

  describe("title line", () => {
    it.each([
      ["that leaves exactly two spaces", "x".repeat(33), "  "],
      ["too long for two spaces before the location column", "x".repeat(34), "  "],
      ["longer than the location column", "x".repeat(60), "  "],
      ["with an emoji, which counts as two UTF-16 units", "😀", " ".repeat(33)],
    ])("places the location after a title %s", async (_case, shortDescription, gap) => {
      const report = aReport()
        .withFinding(findingAtLine1)
        .withRule({ ...hardWait, shortDescription })
        .build();

      const output = await render(report);

      expect(output).toBe(
        blocks(
          "a.spec.ts",
          `E2E001 warning ${shortDescription}${gap}a.spec.ts:1`,
          "Message.",
          oneWarning,
        ),
      );
    });
  });

  describe("snippet", () => {
    it.each([
      ["redacted", 'login("Bearer abc.def")', 'login("Bearer [REDACTED]")'],
      ["cut to its first line", "await expect(total)\n  .toBeVisible()", "await expect(total)"],
      ["cut at a CRLF", "first()\r\nsecond()", "first()"],
      ["trimmed", " \tfirst() \t", "first()"],
    ])("shows the snippet %s", async (_case, code, shown) => {
      const output = await render(aReport().withFinding(finding).build(), {
        readSnippet: () => code,
      });

      expect(output).toBe(
        blocks("(no file)", "E2E001 warning", `  ${shown}`, "Message.", oneWarning),
      );
    });

    it("redacts the whole snippet before cutting it to its first line", async () => {
      const output = await render(aReport().withFinding(finding).build(), {
        redactor: { ...redactor, redact: (text) => text.replace("one\ntwo", "[REDACTED]") },
        readSnippet: () => "login(`one\ntwo`)",
      });

      expect(output).toBe(
        blocks("(no file)", "E2E001 warning", "  login(`[REDACTED]`)", "Message.", oneWarning),
      );
    });

    it.each([
      ["undefined", undefined],
      ["only spaces", "  "],
      ["an empty first line", "\nsecond()"],
    ])("omits the snippet if it is %s", async (_case, code) => {
      const output = await render(aReport().withFinding(finding).build(), {
        readSnippet: () => code,
      });

      expect(output).toBe(blocks("(no file)", "E2E001 warning", "Message.", oneWarning));
    });

    it("never asks for the snippet of E2E012, whose node is the secret", async () => {
      const asked: string[] = [];

      const output = await render(
        aReport()
          .withFinding(finding.with({ ruleId: "E2E012" }))
          .build(),
        {
          readSnippet: ({ ruleId }) => {
            asked.push(ruleId);
            return "const password = value;";
          },
        },
      );

      expect(output).toBe(blocks("(no file)", "E2E012 warning", "Message.", oneWarning));
      expect(asked).toEqual([]);
    });

    it("rejects with the error that readSnippet throws", async () => {
      const error = new Error("unreadable file");

      const rendering = render(aReport().withFinding(finding).build(), {
        readSnippet: () => {
          throw error;
        },
      });

      await expect(rendering).rejects.toBe(error);
    });
  });

  it("removes the trailing line breaks of the message", async () => {
    const report = aReport()
      .withFinding(finding.with({ message: "Message.\r\n\n" }))
      .build();

    const output = await render(report);

    expect(output).toBe(blocks("(no file)", "E2E001 warning", "Message.", oneWarning));
  });

  it("omits a message with only line breaks", async () => {
    const output = await render(
      aReport()
        .withFinding(finding.with({ message: "\r\n\n" }))
        .build(),
    );

    expect(output).toBe(blocks("(no file)", "E2E001 warning", oneWarning));
  });

  it("removes the trailing line breaks of the description before the diff", async () => {
    const suggestion = { description: "Wait for it.\n\n", diff: "+wait();\n" };

    const output = await render(aReport().withFinding(finding.with({ suggestion })).build());

    expect(output).toContain("\n\nSuggestion:\n  Wait for it.\n  +wait();\n\n");
  });

  it("links the docs of the finding rather than those of its rule", async () => {
    const report = aReport()
      .withFinding(finding.with({ docsUrl: "https://example.com/finding" }))
      .withRule({ ...hardWait, docsUrl: "https://example.com/rule" })
      .build();

    const output = await render(report);

    expect(output).toBe(
      blocks(
        "(no file)",
        "E2E001 warning Hard wait detected",
        "Message.",
        "Docs: https://example.com/finding",
        oneWarning,
      ),
    );
  });

  describe("summary", () => {
    const error = finding.with({ severity: "error" });
    const info = finding.with({ severity: "info" });

    it.each([
      ["one error", aReport().withFinding(error), "1 finding: 1 error, 0 warnings, 0 info."],
      [
        "several severities",
        aReport().withFinding(error).withFinding(finding).withFinding(finding),
        "3 findings: 1 error, 2 warnings, 0 info.",
      ],
      [
        "several errors and infos, and one finding in the baseline",
        aReport()
          .withFinding(error)
          .withFinding(error)
          .withFinding(info)
          .withFinding(info)
          .withFinding(error, "unchanged"),
        "4 findings: 2 errors, 0 warnings, 2 info; 1 more in the baseline.",
      ],
    ])("counts the new findings with %s", async (_case, report, summary) => {
      const output = await render(report.build());

      expect(output).toContain(`\n\n${summary}\n`);
    });

    it("shows only the summary if every finding is in the baseline", async () => {
      const report = aReport()
        .withFinding(findingAtLine1, "unchanged")
        .withFinding(error, "unchanged")
        .build();

      const output = await render(report);

      expect(output).toBe("No new findings; 2 in the baseline.\n");
    });
  });

  it("lists every skipped analyzer with its reason", async () => {
    const report = aReport()
      .withSkipped({ analyzer: "a", reason: { kind: "missing-capabilities", missing: ["git"] } })
      .withSkipped({ analyzer: "b", reason: { kind: "duplicate-id" } })
      .withSkipped({
        analyzer: "c",
        reason: { kind: "invalid-config", error: new AtiumError("CONFIG_INVALID", "Bad value.") },
      })
      .withSkipped({
        analyzer: "d",
        reason: { kind: "timeout", error: new AtiumError("ANALYZER_TIMEOUT", "Too slow.") },
      })
      .withSkipped({ analyzer: "e", reason: { kind: "failed", error: new Error("boom") } })
      .withSkipped({ analyzer: "f", reason: { kind: "aborted", error: undefined } })
      .build();

    const output = await render(report);

    expect(output).toBe(`No findings.

Skipped a: missing capabilities (git)
Skipped b: duplicate id
Skipped c: invalid config
Skipped d: timed out
Skipped e: failed
Skipped f: aborted
`);
  });
});
