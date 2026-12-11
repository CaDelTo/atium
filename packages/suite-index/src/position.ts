import type { TSESTree } from "@typescript-eslint/types";
import type { FileIndex } from "./file-index.js";

/** A 1-based position of a {@link FileIndex}. */
export type Position = FileIndex["locators"][number]["location"];

/**
 * A position of the AST as the index writes it.
 *
 * @param position - An ESTree position, with the column from 0.
 * @returns The position with line and column from 1, as in `Finding.location`.
 */
export function positionOf(position: TSESTree.Position): Position {
  return { line: position.line, column: position.column + 1 };
}
