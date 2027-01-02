/** The line breaks of ESLint, which positions count lines with. */
export const LINE_BREAK = /\r\n|[\r\n\u2028\u2029]/gu;

/** A position as ESLint gives it: 1-based line and column. */
export interface SourcePosition {
  readonly line: number;
  readonly column: number;
}

/** The text of a file, addressed by position or by offset as ESLint does. */
export interface SourceText {
  /**
   * @param start - First character.
   * @param end - Position after the last character.
   * @returns The text between both.
   */
  readonly between: (start: SourcePosition, end: SourcePosition) => string;
  /**
   * @param offset - Offset of a character.
   * @returns Its 1-based line.
   */
  readonly lineOf: (offset: number) => number;
  /**
   * @param range - Offsets of the text to replace.
   * @param text - Its replacement.
   * @returns The lines that the range touches, after the replacement.
   */
  readonly replacedLines: (range: readonly [number, number], text: string) => string;
}

/**
 * Prepares the text of a file to read parts of it.
 *
 * @param source - The text. ESLint does not count its byte order mark.
 * @returns Its reader.
 */
export function createSourceText(source: string): SourceText {
  const text = source.replace(/^\uFEFF/u, "");
  const starts = [0];
  for (const { 0: lineBreak, index } of text.matchAll(LINE_BREAK)) {
    starts.push(index + lineBreak.length);
  }
  const startOf = (line: number): number => starts[line - 1] ?? text.length;
  const offsetOf = ({ line, column }: SourcePosition): number => startOf(line) + column - 1;
  // shortcut: linear in the lines of the file, binary search if linting huge files gets slow.
  const lineOf = (offset: number): number => starts.findLastIndex((start) => start <= offset) + 1;
  return {
    between: (start, end) => text.slice(offsetOf(start), offsetOf(end)),
    lineOf,
    replacedLines: ([start, end], replacement) =>
      text.slice(startOf(lineOf(start)), start) +
      replacement +
      text.slice(end, startOf(lineOf(end) + 1)),
  };
}
