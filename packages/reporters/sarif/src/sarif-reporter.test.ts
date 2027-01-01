import { readFileSync } from "node:fs";
import type { Report } from "@atium/core";
import { aFinding, aReport, HEAVY_TEST_TIMEOUT_MS } from "@atium/core/testing";
import { Ajv } from "ajv";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createSarifReporter } from "./sarif-reporter.js";

const renderText = async (report: Report) =>
  z.string().parse(await createSarifReporter().render(report));

// Loose, so the tests also see fields that should not be there.
const LogSchema = z.object({
  runs: z.tuple([
    z.object({
      tool: z.object({
        driver: z.object({
          rules: z.array(
            z.looseObject({ id: z.string(), shortDescription: z.object({ text: z.string() }) }),
          ),
        }),
      }),
      results: z.array(
        z.looseObject({
          ruleId: z.string(),
          level: z.string(),
          message: z.object({ text: z.string() }),
          locations: z.tuple([
            z.looseObject({
              physicalLocation: z.looseObject({
                artifactLocation: z.looseObject({ uri: z.string() }),
              }),
            }),
          ]),
        }),
      ),
    }),
  ]),
});

const renderRun = async (report: Report) =>
  LogSchema.parse(JSON.parse(await renderText(report))).runs[0];

const renderUri = async (file: string) => {
  const report = aReport()
    .withFinding(aFinding().with({ location: { file } }))
    .build();
  const { results } = await renderRun(report);
  return results[0]?.locations[0].physicalLocation.artifactLocation.uri;
};

const officialSchema = z
  .record(z.string(), z.json())
  .parse(
    JSON.parse(
      readFileSync(new URL("../schemas/sarif-schema-2.1.0.json", import.meta.url), "utf8"),
    ),
  );
// The schema is draft-04, which names its identifier "id"; these options compile it unmodified.
const ajv = new Ajv({
  schemaId: "id",
  strict: false,
  validateSchema: false,
  validateFormats: false,
});
ajv.removeKeyword("id");
const validate = ajv.compile(officialSchema);

/** Validation errors of the official schema; empty if it accepts the output. */
const schemaErrors = (output: string) => {
  validate(JSON.parse(output));
  return validate.errors ?? [];
};

const withoutLocation = aFinding().with({
  fingerprint: "00000000000000d1",
  analyzer: "gaps",
  ruleId: "GAP002",
  severity: "info",
  category: "coverage-gap",
  source: "heuristic",
  confidence: "low",
  message: "No test covers the refund flow.",
});

const fullReport = aReport()
  .withToolVersion("1.2.3")
  .withFinding(withoutLocation)
  .withFinding(
    aFinding().with({
      fingerprint: "00000000000000b1",
      analyzer: "flaky",
      ruleId: "FLAKY001",
      severity: "error",
      source: "heuristic",
      confidence: "medium",
      message: "“Inicia sesión” fails for the user {id: 7}.",
      location: { file: "tests/inicio de sesión.spec.ts", line: 12, column: 5 },
      testId: "00000000000000c1",
      evidence: { failures: 3, window: 30 },
    }),
  )
  .withFinding(
    aFinding().with({
      fingerprint: "00000000000000e1",
      ruleId: "E2E005",
      severity: "info",
      category: "maintainability",
      message: "The tests of this file are too long.",
      location: { file: "tests/cart.spec.ts" },
    }),
    "unchanged",
  )
  .withFinding(
    aFinding().with({
      fingerprint: "00000000000000a2",
      location: { file: "tests/cart.spec.ts", line: 21 },
    }),
    "unchanged",
  )
  .withFinding(
    aFinding().with({
      fingerprint: "00000000000000a1",
      location: { file: "tests/cart.spec.ts", line: 7, column: 3 },
      docsUrl: "https://example.com/rules/E2E001",
      owner: "@team-cart",
      suggestion: { description: "Wait for the total to be visible." },
    }),
  )
  .withRule({ id: "FLAKY001", name: "flaky-test", shortDescription: "Flaky test" })
  .withRule({
    id: "E2E005",
    name: "max-test-size",
    shortDescription: "Test over {max} lines",
    docsUrl: "https://example.com/rules/E2E005",
  })
  .withRule({
    id: "E2E001",
    name: "no-hard-wait",
    shortDescription: "Hard wait detected",
    docsUrl: "https://example.com/rules/E2E001",
  })
  .withSkipped({ analyzer: "selectors", reason: { kind: "duplicate-id" } })
  .build();

describe("createSarifReporter", () => {
  it("has the id that --format sarif selects", () => {
    expect(createSarifReporter().id).toBe("sarif");
  });

  it("AC-1: renders a report with several rules as the golden file", async () => {
    const output = await renderText(fullReport);

    // Written by hand from 03-linter.md §11.6; never regenerate it with --update.
    await expect(output).toMatchFileSnapshot("../test/golden/report.golden");
  });

  it("ends the output with exactly one newline", async () => {
    const output = await renderText(fullReport);

    expect(output).toMatch(/[^\n]\n$/);
  });

  it.each([
    ["several rules and findings", fullReport],
    ["no findings or rules", aReport().build()],
    ["only findings without location", aReport().withFinding(withoutLocation).build()],
  ])("AC-2: renders a report with %s as SARIF the schema accepts", async (_case, report) => {
    const output = await renderText(report);

    expect(schemaErrors(output)).toEqual([]);
  });

  // The last two move the content to "properties", a free-form bag, so only the emptied object is invalid.
  it.each([
    {
      change: "an unknown level",
      original: '"level": "warning"',
      altered: '"level": "fatal"',
      invalid: "level",
    },
    {
      change: "a message without text",
      original: '"message": {',
      altered: '"message": {}, "properties": {',
      invalid: "message",
    },
    {
      change: "an empty physicalLocation",
      original: '"physicalLocation": {',
      altered: '"physicalLocation": {}, "properties": {',
      invalid: "locations/0/physicalLocation",
    },
  ])("AC-2: the schema rejects the output altered with $change", async (alteration) => {
    const { original, altered, invalid } = alteration;
    const output = await renderText(fullReport);

    const alteredOutput = output.replace(original, altered);

    expect(alteredOutput).not.toBe(output);
    expect(schemaErrors(alteredOutput)).toContainEqual(
      expect.objectContaining({ instancePath: `/runs/0/results/0/${invalid}` }),
    );
  });

  it.each([
    ["without column", { file: "tests/cart.spec.ts" }],
    ["with a column, which is ignored", { file: "tests/cart.spec.ts", column: 3 }],
  ])("AC-3: a finding without line points to the whole file, %s", async (_case, location) => {
    const report = aReport().withFinding(aFinding().with({ location })).build();

    const { results } = await renderRun(report);

    expect(results.map((result) => result.locations)).toEqual([
      [
        {
          physicalLocation: {
            artifactLocation: { uri: "tests/cart.spec.ts", uriBaseId: "%SRCROOT%" },
          },
        },
      ],
    ]);
    expect(schemaErrors(await renderText(report))).toEqual([]);
  });

  it("leaves out a finding without location and keeps the other results and every rule", async () => {
    const report = aReport()
      .withFinding(withoutLocation)
      .withFinding(aFinding().with({ location: { file: "tests/cart.spec.ts", line: 7 } }))
      .withRule({ id: "E2E001", name: "no-hard-wait", shortDescription: "Hard wait detected" })
      .withRule({ id: "GAP002", name: "uncovered-flow", shortDescription: "Flow without tests" })
      .build();

    const { results, tool } = await renderRun(report);

    expect(results.map(({ ruleId }) => ruleId)).toEqual(["E2E001"]);
    expect(tool.driver.rules.map(({ id }) => id)).toEqual(["E2E001", "GAP002"]);
  });

  it.each([
    ["error", "error"],
    ["warning", "warning"],
    ["info", "note"],
  ] as const)("renders the severity %s as the level %s", async (severity, level) => {
    const report = aReport()
      .withFinding(aFinding().with({ severity, location: { file: "tests/cart.spec.ts" } }))
      .build();

    const { results } = await renderRun(report);

    expect(results.map((result) => result.level)).toEqual([level]);
  });

  it("doubles every brace of the message and of the rule description", async () => {
    const report = aReport()
      .withFinding(
        aFinding().with({ message: "{0} and {{x}}", location: { file: "tests/cart.spec.ts" } }),
      )
      .withRule({ id: "E2E001", name: "no-hard-wait", shortDescription: "Wait of {ms} or }{" })
      .build();

    const { results, tool } = await renderRun(report);

    expect(results.map(({ message }) => message.text)).toEqual(["{{0}} and {{{{x}}}}"]);
    expect(tool.driver.rules.map((rule) => rule.shortDescription.text)).toEqual([
      "Wait of {{ms}} or }}{{",
    ]);
  });

  it.each([
    ["encodes #", "tests/a#b.spec.ts", "tests/a%23b.spec.ts"],
    ["encodes %", "tests/a%20b.spec.ts", "tests/a%2520b.spec.ts"],
    ["encodes a space", "tests/a b.spec.ts", "tests/a%20b.spec.ts"],
    ["encodes ?", "tests/a?b.spec.ts", "tests/a%3Fb.spec.ts"],
    ["keeps / as the separator", "tests/a/b.spec.ts", "tests/a/b.spec.ts"],
    ["replaces a lone high surrogate with U+FFFD", "tests/a\ud800b.ts", "tests/a%EF%BF%BDb.ts"],
    ["replaces a lone low surrogate with U+FFFD", "tests/a\udc00b.ts", "tests/a%EF%BF%BDb.ts"],
  ])("%s in the URI of the file", async (_behavior, file, uri) => {
    expect(await renderUri(file)).toBe(uri);
  });

  // "binary" generates every code point except lone surrogates.
  const filePath = fc
    .array(fc.string({ unit: "binary", minLength: 1 }), { minLength: 1, maxLength: 4 })
    .map((segments) => segments.join("/"));

  it(
    "renders a URI whose decoded segments are those of the path, for any well-formed path",
    async () => {
      await fc.assert(
        fc.asyncProperty(filePath, async (file) => {
          const uri = await renderUri(file);

          // Only the characters encodeURIComponent leaves as they are, escapes and separators.
          expect(uri).toMatch(/^[\w.!~*'()%/-]+$/);
          expect(uri?.split("/").map(decodeURIComponent)).toEqual(file.split("/"));
        }),
        { seed: 20270101, numRuns: 200 },
      );
    },
    HEAVY_TEST_TIMEOUT_MS,
  );
});
