import { isDeepStrictEqual } from "node:util";
import { describe, expect, it } from "vitest";
import { HEAVY_TEST_TIMEOUT_MS } from "../testing/timeouts.js";
import { analyzerReturning, baseContext, findingAt } from "./fakes.test-support.js";
import { runAnalyzers } from "./run-analyzers.js";

describe("runAnalyzers with a large number of findings", () => {
  it(
    "AC-1: returns every finding of an analyzer that returns 200,000 valid findings",
    async () => {
      const context = baseContext();
      // Ascending lines of one file: already in the order of compareFindings.
      const expected = Array.from({ length: 200_000 }, (_, index) =>
        findingAt("lint", "tests/a.spec.ts", index + 1),
      );

      const { findings, skipped } = await runAnalyzers(
        [analyzerReturning("lint", expected)],
        context,
      );

      // Compared one by one, so a failure reports an index and not a diff of 200,000 objects.
      const firstDifference = findings.findIndex(
        (finding, index) => !isDeepStrictEqual(finding, expected[index]),
      );
      expect(findings).toHaveLength(expected.length);
      expect(firstDifference).toBe(-1);
      expect(skipped).toEqual([]);
      // The first entries are enough to diagnose: there could be one per finding.
      expect(context.logger.entries.slice(0, 3)).toEqual([]);
    },
    HEAVY_TEST_TIMEOUT_MS,
  );
});
