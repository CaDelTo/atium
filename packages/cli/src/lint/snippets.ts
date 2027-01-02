/* eslint-disable @typescript-eslint/no-unused-vars -- stub: implemented after the specification tests */
import type { ReportFinding } from "@atium/core";

/** The source of the node a Finding is about. */
export interface LintNode {
  /** The Finding. */
  readonly finding: ReportFinding;
  /** Source text of the node, as written. */
  readonly code: string;
  /** 1-based last line of the node. */
  readonly endLine: number;
}

/** By file, the 1-based lines that hold a secret (E2E012), silenced ones included. */
export type SecretLines = ReadonlyMap<string, ReadonlySet<number>>;

/**
 * Creates the `readSnippet` of the console reporter. A node that shares any
 * line with a secret has no snippet, whatever its rule (03-linter.md §11.2).
 *
 * @param nodes - The node of each Finding.
 * @param secrets - The lines with secrets of each file.
 * @returns The code of the node of a Finding, or `undefined` to show none.
 * Findings are matched by fingerprint, location and rule, not by identity.
 */
export function createSnippetReader(
  _nodes: readonly LintNode[],
  _secrets: SecretLines,
): (finding: ReportFinding) => string | undefined {
  throw new Error("not implemented");
}
