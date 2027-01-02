import type { CrossfileRule } from "../crossfile-rule.js";

/** Code of the rule that reports repeated selectors (03-linter.md §11.4, E2E007). */
export const RULE_REPEATED_SELECTOR = "E2E007";

/**
 * E2E007: reports every use of a selector that `minFiles` or more files repeat
 * outside Page Objects (03-linter.md §11.4).
 */
export const repeatedSelector: CrossfileRule = {
  code: RULE_REPEATED_SELECTOR,
  severity: "warning",
  category: "selectors",
  confidence: "high",
  source: "rule",
  check: () => {
    throw new Error("not implemented");
  },
};
