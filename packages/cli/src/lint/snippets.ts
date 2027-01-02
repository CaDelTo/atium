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
 * Tells whether any line of a range holds a secret.
 *
 * @param secrets - The lines with secrets of the file, if it has any.
 * @param start - 1-based first line of the range.
 * @param end - 1-based last line of the range.
 * @returns `true` if the lines of the range must not be shown.
 */
export function touchesSecret(
  secrets: ReadonlySet<number> | undefined,
  start: number,
  end: number,
): boolean {
  for (let line = start; line <= end; line += 1) {
    if (secrets?.has(line) === true) {
      return true;
    }
  }
  return false;
}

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
  nodes: readonly LintNode[],
  secrets: SecretLines,
): (finding: ReportFinding) => string | undefined {
  const codes = new Map<string, string>();
  for (const { finding, code, endLine } of nodes) {
    const { file = "", line = 1 } = finding.location ?? {};
    if (!touchesSecret(secrets.get(file), line, endLine)) {
      codes.set(keyOf(finding), code);
    }
  }
  return (finding) => codes.get(keyOf(finding));
}

/** Identifies a Finding: `createReport` returns new objects, so identity does not. */
function keyOf({ fingerprint, location, ruleId }: ReportFinding): string {
  return JSON.stringify([fingerprint, location?.file, location?.line, location?.column, ruleId]);
}
