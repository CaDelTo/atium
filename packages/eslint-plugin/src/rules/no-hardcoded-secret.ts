import { createRule } from "../create-rule.js";
import type { AtiumCatalogDocs } from "../create-rule.js";

/** Code of the rule that reports secrets written in tests (03-linter.md §11.3, E2E012). */
export const RULE_HARDCODED_SECRET = "E2E012";

/**
 * `atium/no-hardcoded-secret` (E2E012): reports a string that holds a JWT or a
 * cloud key, and a string with high entropy assigned to a secret-like name.
 * Neither the message nor its data contain the value (03-linter.md §11.3 and
 * §11.3.1).
 */
export const noHardcodedSecret = createRule<[], "secretValue" | "secretPattern", AtiumCatalogDocs>({
  name: "no-hardcoded-secret",
  meta: {
    type: "problem",
    docs: {
      description: "Disallow secrets written in test code",
      code: RULE_HARDCODED_SECRET,
      severity: "error",
      category: "maintainability",
      confidence: "medium",
      source: "rule",
      recommended: true,
    },
    schema: [],
    messages: {
      secretValue:
        "`{{name}}` holds a hardcoded value that looks like a secret. Read it from an environment variable or a secret store instead.",
      secretPattern:
        "Hardcoded {{pattern}} found. Read it from an environment variable or a secret store instead.",
    },
  },
  defaultOptions: [],
  create() {
    throw new Error("not implemented");
  },
});
