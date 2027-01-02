import type { Analyzer, Finding } from "@atium/core";
import { lintFingerprints, ruleDocsUrl } from "@atium/core/pure";
import { titlePathAt } from "@atium/suite-index";
import type { SuiteIndex } from "@atium/suite-index";
import { LintCrossfileConfigSchema } from "./config.js";
import type { LintCrossfileConfig } from "./config.js";
import type { CrossfileRule, RuleHit } from "./crossfile-rule.js";
import { rules } from "./rules/index.js";

/** Name of the analyzer and key of its config section (ADR-0023, section 5). */
const ANALYZER_ID = "lint-crossfile";

/** Options of {@link createLintCrossfileAnalyzer}. */
export interface LintCrossfileAnalyzerOptions {
  /** The index of the suite, as `buildSuiteIndex` returns it. */
  readonly index: SuiteIndex;
}

/** Turns what a rule found into Findings, with the fingerprint of 03-linter.md §11.5. */
function findingsOf(rule: CrossfileRule, hits: readonly RuleHit[]): readonly Finding[] {
  const fingerprints = lintFingerprints(
    hits.map(({ file, location, code }) => ({
      ruleId: rule.code,
      file: file.path,
      titlePath: titlePathAt(file.index, location),
      nodeCode: code,
      ...location,
    })),
  );
  const { code, severity, category, source, confidence } = rule;
  return fingerprints.flatMap((fingerprint, position) => {
    const hit = hits[position];
    return hit === undefined
      ? []
      : {
          fingerprint,
          analyzer: ANALYZER_ID,
          ruleId: code,
          severity,
          category,
          source,
          confidence,
          message: hit.message,
          location: { file: hit.file.path, ...hit.location },
          docsUrl: ruleDocsUrl(code),
        };
  });
}

/**
 * Creates the analyzer that runs the cross-file rules over the index of a
 * suite (ADR-0023, section 6). It reads only the index and its config section,
 * `analyzers["lint-crossfile"]`.
 *
 * @param options - See {@link LintCrossfileAnalyzerOptions}.
 * @returns The analyzer, for `runAnalyzers`; the README has an example.
 */
export function createLintCrossfileAnalyzer({
  index,
}: LintCrossfileAnalyzerOptions): Analyzer<LintCrossfileConfig> {
  return {
    id: ANALYZER_ID,
    version: "1",
    kind: "static",
    requires: [],
    configSchema: LintCrossfileConfigSchema,
    analyze: ({ config }) =>
      Promise.resolve(
        rules
          .filter((rule) => config.rules[rule.code] === "on")
          .flatMap((rule) => findingsOf(rule, rule.check(index, config))),
      ),
  };
}
