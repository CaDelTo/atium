import type { FileIndex } from "./file-index.js";
import type { Position } from "./position.js";

/**
 * The titles for the fingerprint of a finding at a position of a file
 * (03-linter.md §11.4 and §11.5).
 *
 * @param index - The tests and describes of the file.
 * @param position - Where the finding is.
 * @returns The `titlePath` of the innermost test that contains the position;
 * outside every test, that of the innermost describe; otherwise, `[]`.
 */
export function titlePathAt(
  index: Pick<FileIndex, "tests" | "describes">,
  position: Position,
): readonly string[] {
  const contains = ({ range }: FileIndex["describes"][number]): boolean =>
    !isBefore(position, range.start) && isBefore(position, range.end);
  // Both are in source order, so the last one that contains it is the innermost.
  return (index.tests.findLast(contains) ?? index.describes.findLast(contains))?.titlePath ?? [];
}

/** Whether `a` is before `b`. */
function isBefore(a: Position, b: Position): boolean {
  return a.line < b.line || (a.line === b.line && a.column < b.column);
}
