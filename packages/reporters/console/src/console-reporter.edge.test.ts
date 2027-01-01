import { createRedactor, RedactConfigSchema } from "@atium/core";
import type { Report } from "@atium/core";
import { aFinding, aReport } from "@atium/core/testing";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createConsoleReporter } from "./console-reporter.js";
import type { ConsoleReporterOptions } from "./console-reporter.js";

// Expected values come from 03-linter.md §11.2.

const redactor = createRedactor(RedactConfigSchema.parse({}));

const render = (report: Report, options: Partial<ConsoleReporterOptions> = {}) =>
  createConsoleReporter({ env: {}, isTTY: false, redactor, ...options }).render(report);

/** Text dense in line breaks, escape sequences, bidi overrides and Windows separators. */
const hostileText = fc.string({
  unit: fc.oneof(
    fc.constantFrom(
      ...Array.from("\n\r\t\u0000\u001b\u007f\u0085\u009b\u2028\u2029\u202e\u2066\\[m 😀"),
    ),
    fc.string({ unit: "binary", minLength: 1, maxLength: 1 }),
  ),
  maxLength: 20,
});

/** A report and its snippet with `text` inside every field, never empty or blank. */
function renderEverywhere(text: string, isTTY = false) {
  const value = `x${text}x`;
  const report = aReport()
    .withFinding(
      aFinding().with({
        ruleId: value,
        message: value,
        location: { file: value, line: 1 },
        suggestion: { description: value, diff: value },
      }),
    )
    .withRule({
      id: value,
      name: "rule",
      shortDescription: value,
      docsUrl: `https://example.com/${value}`,
    })
    .withSkipped({ analyzer: value, reason: { kind: "duplicate-id" } })
    .build();
  return render(report, { isTTY, readSnippet: () => value });
}

const parameters = { seed: 65, numRuns: 200 };

describe("createConsoleReporter with hostile text", () => {
  it("writes no control, line separator or bidi character but line feed and tab", async () => {
    await fc.assert(
      fc.asyncProperty(hostileText, async (text) => {
        const output = await renderEverywhere(text);

        expect(String(output).replaceAll(/[\n\t]/g, "")).not.toMatch(
          /[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u,
        );
      }),
      parameters,
    );
  });

  it("differs on a terminal only by its own color codes", async () => {
    await fc.assert(
      fc.asyncProperty(hostileText, async (text) => {
        const colored = await renderEverywhere(text, true);

        const plain = await renderEverywhere(text);

        // eslint-disable-next-line no-control-regex -- the codes of §11.2 "Color"
        expect(String(colored).replaceAll(/\u001b\[(?:1|2|22|33|39)m/g, "")).toBe(plain);
      }),
      parameters,
    );
  });

  it.each(["ruleId", "shortDescription", "file", "docsUrl", "analyzer"] as const)(
    "adds no line for line breaks in the %s",
    async (field) => {
      const lines = async (text: string) => {
        const values = {
          ruleId: "E2E001",
          shortDescription: "Title",
          file: "a.spec.ts",
          docsUrl: "",
          analyzer: "lint",
          [field]: `x${text}x`,
        };
        const report = aReport()
          .withFinding(
            aFinding().with({ ruleId: values.ruleId, location: { file: values.file, line: 1 } }),
          )
          .withRule({
            id: values.ruleId,
            name: "rule",
            shortDescription: values.shortDescription,
            docsUrl: `https://example.com/${values.docsUrl}`,
          })
          .withSkipped({ analyzer: values.analyzer, reason: { kind: "duplicate-id" } })
          .build();
        return String(await render(report)).split("\n").length;
      };
      const expected = await lines("");

      await fc.assert(
        fc.asyncProperty(hostileText, async (text) => {
          expect(await lines(text)).toBe(expected);
        }),
        parameters,
      );
    },
  );
});

describe("createConsoleReporter layout", () => {
  it("writes one header for a file with a baseline finding between two new ones", async () => {
    const at = (line: number) => aFinding().with({ location: { file: "a.spec.ts", line } });
    const report = aReport()
      .withFinding(at(1))
      .withFinding(at(2), "unchanged")
      .withFinding(at(3))
      .build();

    const output = String(await render(report));

    expect(output.split("\n").filter((line) => line === "a.spec.ts")).toHaveLength(1);
    expect(output).toContain("a.spec.ts:3");
    expect(output).not.toContain("a.spec.ts:2");
  });

  it("measures the location column on the escaped title", async () => {
    const report = aReport()
      .withFinding(aFinding().with({ location: { file: "a.spec.ts", line: 1 } }))
      .withRule({ id: "E2E001", name: "rule", shortDescription: "\u001b" })
      .build();

    const output = await render(report);

    // 14 of code and severity, 1 space and 6 of the escape leave 29 up to column 51.
    expect(output).toContain(`\nE2E001 warning \\u001b${" ".repeat(29)}a.spec.ts:1\n`);
  });
});
