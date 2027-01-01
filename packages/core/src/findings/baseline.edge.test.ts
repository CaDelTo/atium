import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createReport } from "../report/create-report.js";
import { aFinding } from "../testing/finding-builder.js";
import { thrownAtiumError } from "../testing/thrown-error.js";
import {
  BaselineSchema,
  compareWithBaseline,
  EMPTY_BASELINE,
  parseBaseline,
  serializeBaseline,
  updateBaseline,
} from "./baseline.js";

const SOURCE = ".atium/baseline.json";
const A = "aaaaaaaaaaaaaaaa";
const B = "bbbbbbbbbbbbbbbb";
const C = "cccccccccccccccc";

const findingOf = (fingerprint: string) => aFinding().with({ fingerprint }).build();
const baselineOf = (...fingerprints: string[]) =>
  BaselineSchema.parse({
    schemaVersion: 1,
    findings: fingerprints.map((fingerprint) => ({ fingerprint, ruleId: "E2E001" })),
  });
const fingerprints = fc.array(fc.constantFrom(A, B, C), { maxLength: 8 });
const fileWith = (entry: object) => JSON.stringify({ schemaVersion: 1, findings: [entry] });

describe("baseline purity", () => {
  it("leaves the inputs and EMPTY_BASELINE untouched", () => {
    // Plain objects, unsorted and not frozen, so a mutation would show.
    const entries = baselineOf(B, A).findings.map((entry) => ({ ...entry }));
    const baseline = { schemaVersion: 1 as const, findings: entries };
    const findings = [findingOf(C), findingOf(A)];
    const before = structuredClone({ baseline, findings });

    compareWithBaseline(findings, baseline);
    updateBaseline(baseline, findings);
    serializeBaseline(baseline);
    updateBaseline(EMPTY_BASELINE, findings);

    expect({ baseline, findings }).toStrictEqual(before);
    expect(EMPTY_BASELINE).toStrictEqual({ schemaVersion: 1, findings: [] });
  });
});

describe("compareWithBaseline partition", () => {
  it("classifies every finding once, and leaves nothing new or absent after an update", () => {
    fc.assert(
      fc.property(fingerprints, fingerprints, (known, current) => {
        const baseline = baselineOf(...known);
        const findings = current.map(findingOf);

        const before = compareWithBaseline(findings, baseline);
        const after = compareWithBaseline(findings, updateBaseline(baseline, findings));

        expect(before.new.map((f) => f.fingerprint)).toStrictEqual(
          current.filter((f) => !known.includes(f)),
        );
        expect(before.unchanged.map((f) => f.fingerprint)).toStrictEqual(
          current.filter((f) => known.includes(f)),
        );
        expect(after.new).toStrictEqual([]);
        expect(after.absent).toStrictEqual([]);
        expect(after.unchanged).toHaveLength(findings.length);
      }),
      { seed: 20261068, numRuns: 300 },
    );
  });

  it("gives findings that createReport accepts and counts", () => {
    const result = compareWithBaseline([findingOf(A), findingOf(B)], baselineOf(A));
    const findings = [...result.new, ...result.unchanged];

    const report = createReport({ toolVersion: "1.0.0", findings, rules: [], skipped: [] });

    expect(report.summary.overall).toStrictEqual({ total: 2, new: 1 });
  });

  it("lists every repeated entry as absent when no finding has its fingerprint", () => {
    const { absent } = compareWithBaseline([], baselineOf(A, A));
    expect(absent.map((entry) => entry.fingerprint)).toStrictEqual([A, A]);
  });
});

describe("parseBaseline rejections", () => {
  it.each([
    ["an empty file", ""],
    ["only whitespace", " \r\n"],
    ["a null root", "null"],
    ["an array root", "[]"],
    ["a number root", "1"],
    ["a fractional schemaVersion", '{ "schemaVersion": 1.5, "findings": [] }'],
    ["no findings", '{ "schemaVersion": 1 }'],
    ["an uppercase fingerprint", fileWith({ fingerprint: A.toUpperCase(), ruleId: "E2E001" })],
    ["a short fingerprint", fileWith({ fingerprint: A.slice(1), ruleId: "E2E001" })],
    ["a long fingerprint", fileWith({ fingerprint: `${A}a`, ruleId: "E2E001" })],
    ["an empty ruleId", fileWith({ fingerprint: A, ruleId: "" })],
    ["an empty file path", fileWith({ fingerprint: A, ruleId: "E2E001", file: "" })],
  ])("rejects %s with CONFIG_INVALID and a hint", (_problem, text) => {
    const error = thrownAtiumError(() => parseBaseline(text, SOURCE));

    expect(error.code).toBe("CONFIG_INVALID");
    expect(error.hint).toMatch(/\bGit\b/);
  });

  it("does not quote the content of a file that is not JSON", () => {
    const error = thrownAtiumError(() => parseBaseline("s3cr3t-token", SOURCE));
    expect(error.message).not.toContain("s3cr3t");
  });

  // Collecting the issues of every entry of a 16 MiB file runs out of memory.
  it("stops at the first damaged entry instead of collecting the issues of all", () => {
    const valid = { fingerprint: A, ruleId: "E2E001" };
    const text = JSON.stringify({ schemaVersion: 1, findings: [valid, {}, {}, {}, {}] });

    const error = thrownAtiumError(() => parseBaseline(text, SOURCE));

    expect(error.message).toContain('"findings.1.fingerprint"');
    expect(error.message).not.toContain("findings.2");
    expect(error.message).not.toMatch(/and \d+ more/);
  });

  it("keeps the message short for a huge damaged file", () => {
    const entry = { fingerprint: "x", ruleId: "", ["k".repeat(100_000)]: 1 };
    const text = JSON.stringify({ schemaVersion: 1, findings: Array(1000).fill(entry) });

    const error = thrownAtiumError(() => parseBaseline(text, SOURCE));

    expect(error.message.length).toBeLessThan(2000);
  });
});
