import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { z } from "zod";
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
import type { Baseline } from "./baseline.js";
import type { Finding } from "./finding.js";

// Fixed seed, so a failure reproduces (04-testing.md, "Determinismo").
const runOptions = { seed: 20261068, numRuns: 300 };
const SOURCE = ".atium/baseline.json";

// The example of 13-score-baseline-reports.md §21.3, byte by byte.
const EXAMPLE_TEXT = `{
  "schemaVersion": 1,
  "findings": [
    {
      "fingerprint": "0123456789abcdef",
      "ruleId": "E2E001",
      "file": "tests/cart.spec.ts"
    }
  ]
}
`;

const A = "aaaaaaaaaaaaaaaa";
const B = "bbbbbbbbbbbbbbbb";
const C = "cccccccccccccccc";
const D = "dddddddddddddddd";
const E = "eeeeeeeeeeeeeeee";

type Entry = z.input<typeof BaselineSchema>["findings"][number];

function baselineOf(...findings: Entry[]): Baseline {
  return BaselineSchema.parse({ schemaVersion: 1, findings });
}

const EXAMPLE_BASELINE = BaselineSchema.parse(JSON.parse(EXAMPLE_TEXT));

function findingOf({ fingerprint, ruleId, file }: Entry): Finding {
  const finding = aFinding().with({ fingerprint, ruleId });
  return (file === undefined ? finding : finding.with({ location: { file } })).build();
}

// Few fingerprints, drawn apart from the rule and the file: lists come unsorted,
// repeat entries and hold the same fingerprint with another rule or file.
const entries = fc.array(
  fc.record(
    {
      fingerprint: fc.constantFrom(A, B, C, D, E),
      ruleId: fc.constantFrom("E2E001", "E2E002", "FLAKY001"),
      file: fc.constantFrom("B.spec.ts", "a.spec.ts", "z.spec.ts", "é.spec.ts"),
    },
    { requiredKeys: ["fingerprint", "ruleId"] },
  ),
  { maxLength: 12 },
);
const baselines = entries.map((list) => baselineOf(...list));
const findingLists = entries.map((list) => list.map(findingOf));

function withShuffled<T>(list: readonly T[]): fc.Arbitrary<[readonly T[], T[]]> {
  return fc.tuple(fc.constant(list), fc.shuffledSubarray([...list], { minLength: list.length }));
}

describe("compareWithBaseline", () => {
  it("AC-1: reports a finding whose fingerprint is not in the baseline as new", () => {
    const known = aFinding().build();
    const added = findingOf({ fingerprint: C, ruleId: "E2E001", file: "tests/cart.spec.ts" });

    expect(compareWithBaseline([added, known], EXAMPLE_BASELINE)).toStrictEqual({
      new: [{ ...added, baselineState: "new" }],
      unchanged: [{ ...known, baselineState: "unchanged" }],
      absent: [],
    });
  });

  it("keeps the input order of the findings", () => {
    const unsorted = [C, B].map((fingerprint) => findingOf({ fingerprint, ruleId: "E2E001" }));
    const added = compareWithBaseline(unsorted, EMPTY_BASELINE).new;
    expect(added.map((finding) => finding.fingerprint)).toStrictEqual([C, B]);
  });

  it("AC-1: keeps a finding that moved to another line as unchanged", () => {
    const location = { file: "tests/cart.spec.ts", line: 40 };
    const moved = aFinding().with({ location }).build();

    expect(compareWithBaseline([moved], EXAMPLE_BASELINE)).toStrictEqual({
      new: [],
      unchanged: [{ ...moved, baselineState: "unchanged" }],
      absent: [],
    });
  });

  it("AC-1: reports a baseline entry without a finding as absent", () => {
    const known = findingOf({ fingerprint: A, ruleId: "E2E001" });
    const late = { fingerprint: C, ruleId: "E2E002", file: "z.spec.ts" };
    const early = { fingerprint: B, ruleId: "E2E001", file: "a.spec.ts" };
    const baseline = baselineOf(late, { fingerprint: A, ruleId: "E2E001" }, early);

    expect(compareWithBaseline([known], baseline)).toStrictEqual({
      new: [],
      unchanged: [{ ...known, baselineState: "unchanged" }],
      absent: [late, early],
    });
  });
});

describe("updateBaseline", () => {
  it("AC-2: updateBaseline is idempotent", () => {
    fc.assert(
      fc.property(baselines, findingLists, (baseline, findings) => {
        const once = updateBaseline(baseline, findings);
        expect(updateBaseline(once, findings)).toStrictEqual(once);
      }),
      runOptions,
    );
  });

  it("AC-2: updateBaseline does not depend on the order of findings nor of baseline entries", () => {
    fc.assert(
      fc.property(
        baselines.chain((baseline) => withShuffled(baseline.findings)),
        findingLists.chain(withShuffled),
        ([kept, shuffledKept], [findings, shuffledFindings]) => {
          const shuffled = updateBaseline(baselineOf(...shuffledKept), shuffledFindings);
          expect(shuffled).toStrictEqual(updateBaseline(baselineOf(...kept), findings));
        },
      ),
      runOptions,
    );
  });

  it("AC-2: adds new findings and removes absent entries", () => {
    fc.assert(
      fc.property(baselines, findingLists, (baseline, findings) => {
        const updated = updateBaseline(baseline, findings).findings.map((e) => e.fingerprint);
        const current = new Set(findings.map((finding) => finding.fingerprint));
        expect(new Set(updated)).toStrictEqual(current);
        expect(updated).toHaveLength(current.size);
      }),
      runOptions,
    );
  });

  it("orders entries by file in UTF-16 order, missing last, then by ruleId and fingerprint", () => {
    const ordered: Entry[] = [
      { fingerprint: E, ruleId: "E2E009", file: "B.spec.ts" },
      { fingerprint: D, ruleId: "E2E001", file: "a.spec.ts" },
      { fingerprint: A, ruleId: "E2E002", file: "a.spec.ts" },
      { fingerprint: B, ruleId: "E2E002", file: "a.spec.ts" },
      { fingerprint: C, ruleId: "E2E001" },
    ];

    const updated = updateBaseline(EMPTY_BASELINE, ordered.toReversed().map(findingOf));

    expect(updated).toStrictEqual({ schemaVersion: 1, findings: ordered });
  });

  it("keeps the first entry in order of those that share a fingerprint, and the baseline's over the finding's", () => {
    const baseline = baselineOf(
      { fingerprint: A, ruleId: "E2E001", file: "m.spec.ts" },
      { fingerprint: A, ruleId: "E2E002", file: "b.spec.ts" },
    );
    const findings = [
      findingOf({ fingerprint: A, ruleId: "E2E001", file: "a.spec.ts" }),
      findingOf({ fingerprint: B, ruleId: "E2E001", file: "z.spec.ts" }),
      findingOf({ fingerprint: B, ruleId: "E2E002", file: "c.spec.ts" }),
    ];

    expect(updateBaseline(baseline, findings).findings).toStrictEqual([
      { fingerprint: A, ruleId: "E2E002", file: "b.spec.ts" },
      { fingerprint: B, ruleId: "E2E002", file: "c.spec.ts" },
    ]);
  });

  it("omits file in the entry of a finding without location", () => {
    const { findings } = updateBaseline(EMPTY_BASELINE, [aFinding().build()]);
    expect(findings).toStrictEqual([{ fingerprint: "0123456789abcdef", ruleId: "E2E001" }]);
  });
});

describe("serializeBaseline", () => {
  it("writes the exact bytes of the documented example", () => {
    const { findings } = EXAMPLE_BASELINE;
    expect(serializeBaseline({ findings, schemaVersion: 1 })).toBe(EXAMPLE_TEXT);
  });

  it("writes the same bytes for the same entries in another order", () => {
    const first = { fingerprint: B, ruleId: "E2E001", file: "a.spec.ts" };
    const last = { fingerprint: A, ruleId: "E2E001" };
    const text = serializeBaseline(baselineOf(last, first));

    expect(text).toBe(serializeBaseline(baselineOf(first, last)));
    expect(text.indexOf(B)).toBeLessThan(text.indexOf(A));
  });
});

describe("parseBaseline", () => {
  it.each([
    ["2", '{ "schemaVersion": 2, "entries": [] }', /\b2\b/],
    ["0", '{ "schemaVersion": 0, "findings": [] }', /\b0\b/],
    ["missing", '{ "findings": [] }', /schemaVersion/],
    ["text", '{ "schemaVersion": "1" }', /schemaVersion/],
  ])(
    "AC-3: rejects an unknown schemaVersion with CONFIG_INVALID and a hint (%s)",
    (_found, text, message) => {
      const error = thrownAtiumError(() => parseBaseline(text, SOURCE));

      expect(error.code).toBe("CONFIG_INVALID");
      expect(error.message).toContain(SOURCE);
      expect(error.message).toMatch(message);
      expect(error.message).toMatch(/\b1\b/); // the supported version
      expect(error.hint).toMatch(/update Atium/i);
    },
  );

  it.each([
    ["invalid JSON", '{ "schemaVersion": 1, <<<<<<< HEAD'],
    ["an unknown field", '{ "schemaVersion": 1, "findings": [], "date": "x" }'],
    ["an unknown entry field", EXAMPLE_TEXT.replace('"file"', '"line": 3, "file"')],
  ])("rejects %s with a hint to restore the file from Git", (_problem, text) => {
    const error = thrownAtiumError(() => parseBaseline(text, SOURCE));

    expect(error.code).toBe("CONFIG_INVALID");
    expect(error.message).toContain(SOURCE);
    expect(error.hint).toMatch(/\bGit\b/);
    expect(error.hint).not.toContain("--force");
    expect(error.cause).toBeUndefined();
  });

  it("accepts \\r\\n line endings", () => {
    const text = EXAMPLE_TEXT.replaceAll("\n", "\r\n");
    expect(parseBaseline(text, SOURCE)).toStrictEqual(EXAMPLE_BASELINE);
  });

  it("keeps unsorted and repeated entries as written, as a Git merge can leave them", () => {
    const repeated = { fingerprint: B, ruleId: "E2E001", file: "z.spec.ts" };
    const merged = baselineOf(repeated, { fingerprint: A, ruleId: "E2E001" }, repeated);
    expect(parseBaseline(JSON.stringify(merged), SOURCE)).toStrictEqual(merged);
  });

  it("reads back the baseline that serializeBaseline wrote", () => {
    fc.assert(
      fc.property(findingLists, (findings) => {
        const baseline = updateBaseline(EMPTY_BASELINE, findings);
        expect(parseBaseline(serializeBaseline(baseline), SOURCE)).toStrictEqual(baseline);
      }),
      runOptions,
    );
  });
});
