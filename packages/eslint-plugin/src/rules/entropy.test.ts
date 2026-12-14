import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { shannonEntropy } from "./entropy.js";

/** Tolerance for floating-point sums of -p·log2(p). */
const EPSILON = 1e-9;

/** Number of distinct code points (not UTF-16 units) of `text`. */
const distinctCodePoints = (text: string) => new Set(Array.from(text)).size;

// Any code point, astral ones included, and a small alphabet with astral
// symbols, so that repeated symbols and surrogate pairs show up often.
const anyText = fc.string({ unit: "binary", minLength: 1 });
const repetitiveText = fc.string({
  unit: fc.constantFrom("a", "b", "é", "😀", "𝔸"),
  minLength: 1,
});
const oneCodePoint = fc.string({ unit: "binary", minLength: 1, maxLength: 1 });

describe("AC-2: shannonEntropy", () => {
  it.each([
    { name: "anyText", text: anyText },
    { name: "repetitiveText", text: repetitiveText },
  ])("AC-2: stays between 0 and log2 of the number of distinct code points ($name)", ({ text }) => {
    fc.assert(
      fc.property(text, (value) => {
        const entropy = shannonEntropy(value);

        expect(entropy).toBeGreaterThanOrEqual(0);
        expect(entropy).toBeLessThanOrEqual(Math.log2(distinctCodePoints(value)) + EPSILON);
      }),
    );
  });

  it("AC-2: is 0 for a single symbol repeated any number of times", () => {
    fc.assert(
      fc.property(oneCodePoint, fc.integer({ min: 1, max: 200 }), (symbol, times) => {
        expect(Math.abs(shannonEntropy(symbol.repeat(times)))).toBeLessThan(1e-12);
      }),
    );
  });

  // H = -Σ p·log2(p) over the frequency p of each distinct code point.
  it.each([
    // No symbols: 0 by definition (approved plan of #59).
    { text: "", expected: 0 },
    // a, b at 1/2: 2·(1/2)·1 = 1.
    { text: "ab", expected: 1 },
    // a, b at 2/4 = 1/2: 1.
    { text: "aabb", expected: 1 },
    // a, b, c, d at 1/4: 4·(1/4)·2 = 2.
    { text: "abcd", expected: 2 },
    // t at 2/4, e and s at 1/4: (1/2)·1 + 2·(1/4)·2 = 1.5 (03-linter.md §11.3.1).
    { text: "test", expected: 1.5 },
    // 11 code points, s twice: log2(11) - 2/11 = 3.4594 - 0.1818 = 3.2776 (03-linter.md §11.3.1: 3.28).
    { text: "password123", expected: Math.log2(11) - 2 / 11 },
    // a..d at 1/8, e..l at 1/16: 4·(1/8)·3 + 8·(1/16)·4 = 3.5, the threshold of E2E012.
    { text: "aabbccddefghijkl", expected: 3.5 },
    // One code point twice, though it is four UTF-16 units of two kinds: 0.
    { text: "😀😀", expected: 0 },
    // Two code points at 1/2: 1.
    { text: "a😀", expected: 1 },
  ])('AC-2: gives $expected bits per code point for "$text"', ({ text, expected }) => {
    expect(shannonEntropy(text)).toBeCloseTo(expected, 9);
  });
});
