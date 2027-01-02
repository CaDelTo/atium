import type { Analyzer } from "@atium/core";
import type { SuiteIndex } from "@atium/suite-index";
import type { LintCrossfileConfig } from "./config.js";

/** Options of {@link createLintCrossfileAnalyzer}. */
export interface LintCrossfileAnalyzerOptions {
  /** The index of the suite, as `buildSuiteIndex` returns it. */
  readonly index: SuiteIndex;
}

/**
 * Creates the analyzer that runs the cross-file rules over the index of a
 * suite (ADR-0023, section 6). It reads only the index and its config section,
 * `analyzers["lint-crossfile"]`.
 *
 * @param options - See {@link LintCrossfileAnalyzerOptions}.
 * @returns The analyzer, for `runAnalyzers`.
 *
 * @example
 * ```ts
 * const { findings } = await runAnalyzers([createLintCrossfileAnalyzer({ index })], {
 *   configs: config.analyzers,
 *   project: { root },
 *   logger,
 *   scheduler: systemScheduler,
 * });
 * ```
 */
export function createLintCrossfileAnalyzer(
  options: LintCrossfileAnalyzerOptions,
): Analyzer<LintCrossfileConfig> {
  throw new Error(`not implemented for ${String(options.index.files.length)} files`);
}
