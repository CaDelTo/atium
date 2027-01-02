import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createSourceText } from "./source-text.js";
import type { SourcePosition } from "./source-text.js";

// Fixed seed, so a failure reproduces (04-testing.md, "Determinismo").
const runOptions = { seed: 20270101, numRuns: 500 };

const BREAKS = ["\n", "\r\n", "\r", "\u2028", "\u2029"];
const tokens = fc
  .array(fc.constantFrom("a", " ", "é", "😀", ...BREAKS))
  // Adjacent "\r" and "\n" would be the single break "\r\n".
  .filter((list) => !list.some((token, i) => token === "\r" && list[i + 1] === "\n"));

/** The position of each offset, its end included, as ESLint counts them. */
function positionsOf(list: readonly string[]): SourcePosition[] {
  let line = 1;
  let column = 1;
  const positions = list.flatMap((token) => {
    const inside = Array.from({ length: token.length }, (_, i) => ({ line, column: column + i }));
    column += token.length;
    if (BREAKS.includes(token)) {
      line += 1;
      column = 1;
    }
    return inside;
  });
  return [...positions, { line, column }];
}

describe("createSourceText", () => {
  it("reads contiguous pieces and lines that agree with the positions, with or without BOM", () => {
    fc.assert(
      fc.property(tokens, fc.array(fc.nat()), fc.boolean(), (list, cuts, hasBom) => {
        const text = list.join("");
        const positions = positionsOf(list);
        const offsets = [0, ...cuts.map((cut) => cut % (text.length + 1)), text.length];
        offsets.sort((a, b) => a - b);

        const source = createSourceText(hasBom ? `\uFEFF${text}` : text);

        offsets.slice(1).forEach((end, i) => {
          const start = offsets[i] ?? 0;
          const [from, to] = [positions[start], positions[end]];
          expect(from && to && source.between(from, to)).toBe(text.slice(start, end));
        });
        const linesByOffset = positions.map((_, offset) => source.lineOf(offset));
        expect(linesByOffset).toEqual(positions.map(({ line }) => line));
      }),
      runOptions,
    );
  });
});
