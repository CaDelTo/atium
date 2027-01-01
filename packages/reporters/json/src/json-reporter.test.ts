import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as path from "node:path";
import { createReport } from "@atium/core";
import type { Report } from "@atium/core";
import { aFinding, aReport, HEAVY_TEST_TIMEOUT_MS, rejectedAtiumError } from "@atium/core/testing";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createJsonReporter } from "./json-reporter.js";

const runOptions = { seed: 20261231, numRuns: 200 };

const render = (report: Report) => createJsonReporter().render(report);

const renderText = async (report: Report) => z.string().parse(await render(report));

const hardWait = aFinding().with({
  fingerprint: "00000000000000a1",
  location: { file: "tests/cart.spec.ts", line: 7, column: 3 },
  docsUrl: "https://example.com/rules/E2E001",
  owner: "@team-cart",
  suggestion: {
    description: "Wait for the total to be visible.",
    diff: '-await page.waitForTimeout(500);\n+await expect(page.getByText("Total")).toBeVisible();\n',
  },
});

const flakyLogin = aFinding().with({
  fingerprint: "00000000000000b1",
  analyzer: "flaky",
  ruleId: "FLAKY001",
  severity: "error",
  source: "heuristic",
  confidence: "medium",
  message: "“Inicia sesión” passes and fails on the same commit.",
  location: { file: "tests/login.spec.ts", line: 12, column: 5 },
  testId: "00000000000000c1",
  evidence: {
    rate: { upper: 0.4, lower: 0.1 },
    attempts: [
      { status: "passed", error: null },
      { status: "failed", error: "Timeout" },
    ],
    Window: 30,
  },
});

/** Every field of the report schema, with both variants of `skippedAnalyzers`. */
const fullReport = aReport()
  .withToolVersion("1.2.3")
  .withFinding(
    aFinding().with({
      fingerprint: "00000000000000d1",
      analyzer: "gaps",
      ruleId: "GAP002",
      severity: "info",
      category: "coverage-gap",
      source: "heuristic",
      confidence: "low",
      message: "No test covers the refund flow.",
    }),
    "unchanged",
  )
  .withFinding(flakyLogin)
  .withFinding(
    aFinding().with({
      fingerprint: "00000000000000a2",
      location: { file: "tests/cart.spec.ts", line: 21 },
    }),
    "unchanged",
  )
  .withFinding(hardWait)
  .withRule({ id: "FLAKY001", name: "flaky-test", shortDescription: "Flaky test" })
  .withRule({
    id: "E2E001",
    name: "no-hard-wait",
    shortDescription: "Hard wait detected",
    docsUrl: "https://example.com/rules/E2E001",
  })
  .withSkipped({ analyzer: "selectors", reason: { kind: "duplicate-id" } })
  .withSkipped({
    analyzer: "network",
    reason: { kind: "missing-capabilities", missing: ["network", "history"] },
  })
  .build();

describe("createJsonReporter", () => {
  it("has the id that --format json selects", () => {
    expect(createJsonReporter().id).toBe("json");
  });

  it("AC-1: renders a report with several findings as the golden file", async () => {
    const output = await renderText(fullReport);

    // Written by hand from 13-score-baseline-reports.md §21.5; never regenerate it with --update.
    await expect(output).toMatchFileSnapshot("../test/golden/report.golden");
  });

  it("ends the output with exactly one newline", async () => {
    const output = await renderText(fullReport);

    expect(output).toMatch(/[^\n]\n$/);
  });

  describe("the published JSON Schema", () => {
    const core = path.dirname(createRequire(import.meta.url).resolve("@atium/core/package.json"));
    const schemaText = readFileSync(path.join(core, "schemas", "report.v1.json"), "utf8");
    const publishedSchema = z.fromJSONSchema(
      z.record(z.string(), z.json()).parse(JSON.parse(schemaText)),
    );

    it.each([
      ["every field of the schema", fullReport],
      ["no findings, rules or skipped analyzers", aReport().build()],
    ])("AC-2: renders a report with %s as JSON that the schema accepts", async (_case, report) => {
      const output: unknown = JSON.parse(await renderText(report));

      expect(publishedSchema.safeParse(output)).toMatchObject({ success: true });
      expect(output).toEqual(report);
    });

    it.each([
      ["an unknown severity", '"severity": "error"', '"severity": "fatal"'],
      ["another schema version", '"schemaVersion": 1', '"schemaVersion": 2'],
      ["an unknown field", '"schemaVersion": 1', '"schemaVersion": 1, "extra": true'],
    ])("AC-2: the schema rejects the output altered with %s", async (_case, original, altered) => {
      const output = await renderText(fullReport);

      const alteredOutput: unknown = JSON.parse(output.replace(original, altered));

      expect(publishedSchema.safeParse(alteredOutput)).toMatchObject({ success: false });
    });
  });

  // Small domains, so findings often share file, line and rule and differ only in the fingerprint.
  const findingFields = fc.record(
    {
      fingerprint: fc.constantFrom("00000000000000a1", "00000000000000a2", "00000000000000a3"),
      ruleId: fc.constantFrom("E2E001", "E2E002"),
      severity: fc.constantFrom("info", "warning", "error"),
      message: fc.string({ minLength: 1 }),
      baselineState: fc.constantFrom("new", "unchanged"),
      location: fc.record(
        {
          file: fc.constantFrom("tests/a.spec.ts", "tests/b.spec.ts"),
          line: fc.integer({ min: 1, max: 2 }),
          column: fc.integer({ min: 1, max: 2 }),
        },
        { requiredKeys: ["file"] },
      ),
    },
    { requiredKeys: ["fingerprint", "ruleId", "severity", "message", "baselineState"] },
  );

  // compareFindings treats findings with the same key as equal and keeps their input order (§21.5).
  const shuffledFindings = fc
    .uniqueArray(
      findingFields.map(({ baselineState, ...fields }) => ({
        ...aFinding().with(fields).build(),
        baselineState,
      })),
      {
        minLength: 2,
        maxLength: 12,
        selector: ({ location, ruleId, fingerprint }) =>
          JSON.stringify([location?.file, location?.line, location?.column, ruleId, fingerprint]),
      },
    )
    .chain((findings) => fc.tuple(fc.constant(findings), shuffled(findings)));

  it(
    "AC-3: renders the same bytes whatever the order of the findings",
    async () => {
      await fc.assert(
        fc.asyncProperty(shuffledFindings, async ([findings, permutation]) => {
          const input = { toolVersion: "1.2.3", rules: [], skipped: [] };

          const output = await render(createReport({ ...input, findings }));
          const permuted = await render(createReport({ ...input, findings: permutation }));

          expect(permuted).toBe(output);
        }),
        runOptions,
      );
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  // z.json() only changes the type, from fast-check's JSON value to the one of evidence.
  const jsonValue = fc.jsonValue({ maxDepth: 1 }).map((value) => z.json().parse(value));
  const shuffledEntries = fc
    .uniqueArray(fc.tuple(fc.string(), jsonValue), {
      minLength: 2,
      maxLength: 8,
      selector: ([key]) => key,
    })
    .chain((entries) => fc.tuple(fc.constant(entries), shuffled(entries)));

  it(
    "AC-3: renders the same bytes whatever the order of the keys of evidence, at any depth",
    async () => {
      await fc.assert(
        fc.asyncProperty(shuffledEntries, async ([entries, permutation]) => {
          const withEvidence = (order: typeof entries) => {
            const value = Object.fromEntries(order);
            const evidence = { ...value, nested: value, list: [value] };
            return aReport().withFinding(aFinding().with({ evidence })).build();
          };

          const output = await render(withEvidence(entries));
          const permuted = await render(withEvidence(permutation));

          expect(permuted).toBe(output);
        }),
        runOptions,
      );
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it.each([
    [
      "sorts keys by UTF-16 code units, not by locale or code point",
      { "～": 1, "😀": 2, é: 3, z: 4, Z: 5 },
      [
        '        "Z": 5,',
        '        "z": 4,',
        '        "é": 3,',
        '        "😀": 2,',
        '        "～": 1',
      ],
    ],
    [
      "puts integer keys first, in numeric order",
      { b: 1, "12": 2, "!": 3, "3": 4 },
      ['        "3": 4,', '        "12": 2,', '        "!": 3,', '        "b": 1'],
    ],
    [
      "keeps the order of arrays",
      { steps: ["c", "a", "b"] },
      ['        "steps": [', '          "c",', '          "a",', '          "b"', "        ]"],
    ],
  ])("%s", async (_behavior, evidence, lines) => {
    const report = aReport().withFinding(aFinding().with({ evidence })).build();

    const output = await renderText(report);

    expect(output).toContain(['      "evidence": {', ...lines, "      },"].join("\n"));
  });

  it.each([
    ["an empty toolVersion", { ...aReport().build(), toolVersion: "" }],
    ["an unknown field", { ...aReport().build(), extra: true }],
  ])("rejects a report with %s with MODEL_INVALID", async (_case, report) => {
    // A synchronous throw would escape rejectedAtiumError and fail the test.
    const error = await rejectedAtiumError(render(report));

    expect(error.code).toBe("MODEL_INVALID");
  });
});

function shuffled<T>(items: T[]): fc.Arbitrary<T[]> {
  return fc.shuffledSubarray(items, { minLength: items.length });
}
