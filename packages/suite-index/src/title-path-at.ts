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
  throw new Error(`not implemented: ${String(index.tests.length)} ${String(position.line)}`);
}
