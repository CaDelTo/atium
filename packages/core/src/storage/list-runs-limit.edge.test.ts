import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseListRunsQuery } from "./list-runs-query.js";

// Fixed seed, so a failure reproduces (04-testing.md, "Determinismo").
const runOptions = { seed: 20270102, numRuns: 500 };

// The range of 15-storage.md §23.2.2, written out so the test does not follow the constant.
const isAllowed = (limit: number): boolean => Number.isInteger(limit) && limit >= 1 && limit <= 500;

describe("parseListRunsQuery limit", () => {
  it("returns every integer from 1 to 500 unchanged", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 500 }), (limit) => {
        expect(parseListRunsQuery({ limit }).limit).toBe(limit);
      }),
      runOptions,
    );
  });

  it("rejects every other number with a RangeError", () => {
    const disallowed = fc
      .oneof(
        fc.integer(),
        // Includes NaN, both infinities and huge values.
        fc.double(),
        // Fractions inside and just around the range.
        fc.double({ min: -1, max: 502, noNaN: true }),
      )
      .filter((limit) => !isAllowed(limit));

    fc.assert(
      fc.property(disallowed, (limit) => {
        expect(() => parseListRunsQuery({ limit })).toThrow(RangeError);
      }),
      runOptions,
    );
  });
});
