/* eslint-disable @typescript-eslint/no-unused-vars -- stub: implemented after the specification tests */
import type { Redactor, ReportFinding } from "@atium/core";
import type { FileIndex } from "@atium/suite-index";
import type { Linter } from "eslint";
import type { RuleCatalog } from "./rule-catalog.js";
import type { LintNode, SecretLines } from "./snippets.js";

/** What ESLint found in a file. */
export interface LintedFile {
  /** POSIX path, relative to the working directory. */
  readonly file: string;
  /** Text of the file, as ESLint read it. */
  readonly source: string;
  /** The problems of every rule. */
  readonly messages: readonly Linter.LintMessage[];
  /** The problems silenced with `eslint-disable`. */
  readonly suppressedMessages: readonly Linter.LintMessage[];
  /** The index of the file, if it could be parsed. */
  readonly index: Pick<FileIndex, "tests" | "describes"> | undefined;
}

/** The result of {@link toFindings}. */
export interface LintFindings {
  /** The Findings, all of them `new`. */
  readonly findings: readonly ReportFinding[];
  /** The node of each Finding, for its snippet. */
  readonly nodes: readonly LintNode[];
  /** The lines that no output may show. */
  readonly secrets: SecretLines;
}

/**
 * Turns the ESLint messages of Atium's rules, and of their external
 * equivalents, into Findings (03-linter.md §11.10); the other messages are
 * ignored. If a rule and its equivalent report the same position, only the
 * Finding of Atium's rule is kept.
 *
 * @param files - What ESLint found in each file.
 * @param catalog - The per-file rules.
 * @param redactor - Applied to the message and the suggestion. The fingerprint
 * uses the code as written.
 * @returns The Findings, with what their snippets need.
 */
export function toFindings(
  _files: readonly LintedFile[],
  _catalog: RuleCatalog,
  _redactor: Redactor,
): LintFindings {
  throw new Error("not implemented");
}
