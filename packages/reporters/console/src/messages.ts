// Every text of the console report, in English (ADR-0019). Format: 03-linter.md §11.2.
import { assertNever } from "@atium/core";
import type { Report, SkippedAnalyzerEntry } from "@atium/core";

/** Header of the findings without location. */
export const NO_FILE = "(no file)";
/** First line of the suggestion block. */
export const SUGGESTION_HEADER = "Suggestion:";
/** Goes before the URL of the documentation. */
export const DOCS_PREFIX = "Docs: ";

/**
 * Counts the new findings by severity and those already in the baseline.
 *
 * @param summary - Summary of the report.
 * @returns The sentence, without a line feed.
 */
export function summaryText({ overall, bySeverity }: Report["summary"]): string {
  const inBaseline = overall.total - overall.new;
  if (overall.total === 0) {
    return "No findings.";
  }
  if (overall.new === 0) {
    return `No new findings; ${String(inBaseline)} in the baseline.`;
  }
  const counts = [
    count(bySeverity.error.new, "error"),
    count(bySeverity.warning.new, "warning"),
    `${String(bySeverity.info.new)} info`,
  ].join(", ");
  const baseline = inBaseline === 0 ? "" : `; ${String(inBaseline)} more in the baseline`;
  return `${count(overall.new, "finding")}: ${counts}${baseline}.`;
}

function count(amount: number, noun: string): string {
  return `${String(amount)} ${noun}${amount === 1 ? "" : "s"}`;
}

/**
 * Says why an analyzer was skipped.
 *
 * @param entry - The skipped analyzer.
 * @returns The reason, without the name of the analyzer.
 */
export function skipReasonText(entry: SkippedAnalyzerEntry): string {
  switch (entry.reason) {
    case "missing-capabilities":
      return `missing capabilities (${entry.missing.join(", ")})`;
    case "duplicate-id":
      return "duplicate id";
    case "invalid-config":
      return "invalid config";
    case "timeout":
      return "timed out";
    case "failed":
    case "aborted":
      return entry.reason;
    default:
      return assertNever(entry);
  }
}
