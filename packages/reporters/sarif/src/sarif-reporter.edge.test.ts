import { readFileSync } from "node:fs";
import type { Report } from "@atium/core";
import { aFinding, aReport, HEAVY_TEST_TIMEOUT_MS } from "@atium/core/testing";
import { Ajv } from "ajv";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createSarifReporter } from "./sarif-reporter.js";

const render = async (report: Report) => String(await createSarifReporter().render(report));

// What survives writing the output to a UTF-8 file and reading it back.
const readBack = (output: string): unknown => JSON.parse(Buffer.from(output, "utf8").toString());

const LogSchema = z.object({
  runs: z.tuple([
    z.object({
      results: z.array(
        z.object({
          ruleId: z.string(),
          message: z.object({ text: z.string() }),
          partialFingerprints: z.record(z.string(), z.string()),
        }),
      ),
    }),
  ]),
});
const resultsOf = (output: string) => LogSchema.parse(readBack(output)).runs[0].results;

// The schema is draft-04; these options compile it unmodified.
const ajv = new Ajv({
  schemaId: "id",
  strict: false,
  validateSchema: false,
  validateFormats: false,
});
ajv.removeKeyword("id");
const validate = ajv.compile(
  z
    .record(z.string(), z.json())
    .parse(
      JSON.parse(
        readFileSync(new URL("../schemas/sarif-schema-2.1.0.json", import.meta.url), "utf8"),
      ),
    ),
);

// "binary" includes controls, but not lone surrogates: the round trip test covers them.
const text = fc.string({ unit: "binary", minLength: 1 });
const position = fc.integer({ min: 1, max: Number.MAX_SAFE_INTEGER });
const location = fc.record(
  { file: text, line: position, column: position },
  { requiredKeys: ["file"] },
);
const finding = fc
  .record(
    {
      // Few values, so that identical findings and shared locations happen.
      fingerprint: fc.constantFrom("00000000000000a1", "00000000000000a2"),
      ruleId: text,
      severity: fc.constantFrom("error", "warning", "info"),
      message: text,
      location,
    },
    { requiredKeys: ["fingerprint", "ruleId", "severity", "message"] },
  )
  .map((fields) => aFinding().with(fields));
const rules = fc.uniqueArray(fc.record({ id: text, name: text, shortDescription: text }), {
  selector: (rule) => rule.id,
  maxLength: 4,
});
const anyReport = fc
  .record({ findings: fc.array(finding, { maxLength: 6 }), rules })
  .map((input) => {
    const withRules = input.rules.reduce((builder, rule) => builder.withRule(rule), aReport());
    return input.findings.reduce((builder, added) => builder.withFinding(added), withRules).build();
  });

describe("createSarifReporter edge cases", () => {
  it(
    "renders any report as valid SARIF with one result per located finding, in report order",
    async () => {
      await fc.assert(
        fc.asyncProperty(anyReport, async (report) => {
          const output = await render(report);

          expect(validate(readBack(output)), ajv.errorsText(validate.errors)).toBe(true);
          expect(
            resultsOf(output).map((result) => [
              result.ruleId,
              result.message.text,
              result.partialFingerprints["findingFingerprint/v1"],
            ]),
          ).toEqual(
            report.findings
              .filter((item) => item.location !== undefined)
              .map((item) => [
                item.ruleId,
                item.message.replaceAll("{", "{{").replaceAll("}", "}}"),
                item.fingerprint,
              ]),
          );
        }),
        { seed: 20270101, numRuns: 200 },
      );
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it.each([
    ["line breaks and tabs", "a\r\nb\tc"],
    ["line and paragraph separators", "a\u2028b\u2029c"],
    ["C0 controls and DEL", "\u0000\u001b[31m\u001f\u007f"],
    ["lone surrogates", "\udc00 and \ud800"],
  ])("keeps %s of a message through a UTF-8 round trip", async (_case, message) => {
    const report = aReport()
      .withFinding(aFinding().with({ message, location: { file: "a.spec.ts" } }))
      .build();

    const output = await render(report);

    expect(resultsOf(output).map((result) => result.message.text)).toEqual([message]);
  });

  it("keeps both of two identical findings, even without a rule descriptor", async () => {
    const twin = aFinding().with({ location: { file: "a.spec.ts", line: 1 } });
    const report = aReport().withFinding(twin).withFinding(twin).build();

    const output = await render(report);

    expect(resultsOf(output).map((result) => result.ruleId)).toEqual(["E2E001", "E2E001"]);
    expect(validate(readBack(output))).toBe(true);
  });

  it("does not modify a report that is not frozen", async () => {
    const report = structuredClone(
      aReport()
        .withFinding(aFinding().with({ message: "{0}", location: { file: "a b.spec.ts" } }))
        .withRule({ id: "E2E001", name: "no-hard-wait", shortDescription: "{ms}" })
        .build(),
    );
    const before = structuredClone(report);

    await render(report);

    expect(report).toEqual(before);
  });
});
