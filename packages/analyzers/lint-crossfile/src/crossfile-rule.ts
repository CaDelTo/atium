import type { Finding } from "@atium/core/pure";
import type { IndexedLocator, ResolvedSuiteFile, SuiteIndex } from "@atium/suite-index";
import type { CrossfileRuleCode, LintCrossfileConfig } from "./config.js";

/** A problem that a rule found, before it is a Finding. */
export interface RuleHit {
  /** The file that has it. */
  readonly file: ResolvedSuiteFile;
  /** Where the reported node starts. */
  readonly location: IndexedLocator["location"];
  /** Source text of the node, for the fingerprint (03-linter.md §11.5). */
  readonly code: string;
  /** What the Finding says. */
  readonly message: string;
}

/**
 * A rule that needs the whole suite. Besides `check`, its fields are its row of
 * the catalogue (03-linter.md §11.8).
 */
export interface CrossfileRule extends Pick<
  Finding,
  "severity" | "category" | "confidence" | "source"
> {
  /** Stable code, such as `E2E007`; also its key in the config. */
  readonly code: CrossfileRuleCode;
  /**
   * Finds the problems. Pure: the same index and config give the same hits, in
   * the same order.
   */
  readonly check: (index: SuiteIndex, config: LintCrossfileConfig) => readonly RuleHit[];
}
