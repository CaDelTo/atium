/**
 * Cross-file rules of `atium lint` (03-linter.md §11.4): an analyzer that
 * checks the index of a whole suite, for what ESLint cannot see in one file.
 *
 * @packageDocumentation
 */
export { createLintCrossfileAnalyzer } from "./analyzer.js";
export type { LintCrossfileAnalyzerOptions } from "./analyzer.js";
export type { LintCrossfileConfig } from "./config.js";
