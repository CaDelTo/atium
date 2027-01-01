import type { Report } from "@atium/core";
import { aFinding, aReport, HEAVY_TEST_TIMEOUT_MS, rejectedAtiumError } from "@atium/core/testing";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createJsonReporter } from "./json-reporter.js";

const render = async (report: Report) => String(await createJsonReporter().render(report));

const reportWith = (text: string) =>
  aReport()
    .withFinding(aFinding().with({ message: `m${text}`, evidence: { [`k${text}`]: text } }))
    .build();

// What survives writing the output to a UTF-8 file and reading it back.
const readBack = (output: string): unknown => JSON.parse(Buffer.from(output, "utf8").toString());

describe("createJsonReporter edge cases", () => {
  it.each([
    ["line breaks and tabs", "a\r\nb\tc"],
    ["line and paragraph separators", "a\u2028b\u2029c"],
    ["C0 controls and DEL", "\u0000\u001b[31m\u001f\u007f"],
    ["lone surrogates", "\udc00 and \ud800"],
  ])("keeps %s through a UTF-8 round trip", async (_case, text) => {
    const report = reportWith(text);

    const output = await render(report);

    expect(readBack(output)).toEqual(report);
  });

  it(
    "keeps any sequence of code units through a UTF-8 round trip",
    async () => {
      await fc.assert(
        fc.asyncProperty(fc.string({ unit: "binary" }), async (text) => {
          const report = reportWith(text);

          const output = await render(report);

          expect(readBack(output)).toEqual(report);
        }),
        { seed: 20270101, numRuns: 200 },
      );
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it("does not modify a report that is not frozen", async () => {
    const report = structuredClone(
      aReport()
        .withFinding(aFinding().with({ evidence: { b: [{ d: 1, c: 2 }], a: 3 } }))
        .build(),
    );
    const before = JSON.stringify(report);

    await render(report);

    expect(JSON.stringify(report)).toBe(before);
  });

  it("rejects a huge invalid report with a short message, a hint and no cause", async () => {
    const report = Object.assign(structuredClone(aReport().build()), {
      findings: Array.from({ length: 1_000 }, () => ({})),
      ["x".repeat(100_000)]: true,
    });

    const error = await rejectedAtiumError(createJsonReporter().render(report));

    expect(error.message.length).toBeLessThan(5_000);
    expect(error.hint).toContain("createReport");
    expect(error.cause).toBeUndefined();
  });
});
