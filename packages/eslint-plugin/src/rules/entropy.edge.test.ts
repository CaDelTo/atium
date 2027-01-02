import { HEAVY_TEST_TIMEOUT_MS } from "@atium/core/testing";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { shannonEntropy } from "./entropy.js";

// Expected values follow 03-linter.md §11.3 (E2E012): H = -Σ p·log2(p) over
// distinct code points.
const EPSILON = 1e-9;

describe("shannonEntropy edge cases", () => {
  it("counts a surrogate pair as one code point", () => {
    expect(shannonEntropy("😀😀")).toBe(0);
  });

  it("counts lone surrogates as one code point each", () => {
    const text = Array.from({ length: 16 }, (_, i) => String.fromCharCode(0xd800 + i)).join("");

    expect(shannonEntropy(text)).toBeCloseTo(4, 9);
  });

  it("treats a high surrogate and a low surrogate that do not pair as different symbols", () => {
    expect(shannonEntropy("\ude00\ude00\ud83d\ud83d")).toBeCloseTo(1, 9);
  });

  it("is log2(n) for n distinct code points of different planes", () => {
    expect(shannonEntropy("aé一😀")).toBeCloseTo(2, 9);
  });

  it("handles a very long text of one symbol", () => {
    expect(shannonEntropy("x".repeat(1_000_000))).toBe(0);
  });

  it(
    "does not depend on the order of the symbols",
    () => {
      fc.assert(
        fc.property(
          fc.array(fc.string({ unit: "binary", minLength: 1, maxLength: 1 })),
          (units) => {
            const forward = shannonEntropy(units.join(""));
            const backward = shannonEntropy([...units].reverse().join(""));

            expect(Math.abs(forward - backward)).toBeLessThan(EPSILON);
          },
        ),
      );
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it(
    "does not change when the whole text repeats",
    () => {
      fc.assert(
        fc.property(
          fc.string({ unit: "binary", minLength: 1, maxLength: 40 }),
          fc.integer({ min: 2, max: 5 }),
          (text, times) => {
            expect(
              Math.abs(shannonEntropy(text.repeat(times)) - shannonEntropy(text)),
            ).toBeLessThan(EPSILON);
          },
        ),
      );
    },
    HEAVY_TEST_TIMEOUT_MS,
  );
});
