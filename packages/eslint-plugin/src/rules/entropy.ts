/**
 * Shannon entropy of a text, in bits per character: -Σ p·log2(p) over the
 * frequency p of each distinct code point. It is 0 for `""` and for a single
 * repeated symbol, and at most log2 of the number of distinct code points.
 * Source: 03-linter.md §11.3, E2E012.
 *
 * @param text - Any text.
 * @returns The entropy, in bits per character.
 */
export function shannonEntropy(text: string): number {
  throw new Error(`not implemented: ${String(text.length)}`);
}
