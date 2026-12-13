import { createRule } from "../create-rule.js";
import type { AtiumCatalogDocs } from "../create-rule.js";
import { REQUIRE_ASSERTION_DEFAULTS } from "../defaults.js";

/** Code of the rule that reports a test without enough assertions (03-linter.md §11.3, E2E006). */
export const RULE_REQUIRE_ASSERTION = "E2E006";

/** Options of `atium/require-assertion`. */
export interface RequireAssertionOptions {
  /** A test with at least one action and fewer assertions than this is reported. */
  readonly minAssertions: number;
}

/**
 * `atium/require-assertion` (E2E006): reports a test with at least one action
 * and fewer than `minAssertions` assertions (03-linter.md §11.3 and §11.3.1).
 * A call to a helper of the same file that contains an assertion counts as
 * one; a test that calls an imported helper is left to E2E006b.
 */
export const requireAssertion = createRule<
  [RequireAssertionOptions],
  "missingAssertion",
  AtiumCatalogDocs
>({
  name: "require-assertion",
  meta: {
    type: "suggestion",
    docs: {
      description: "Require assertions in tests that perform actions",
      code: RULE_REQUIRE_ASSERTION,
      severity: "warning",
      category: "assertions",
      confidence: "medium",
      source: "rule",
      recommended: true,
    },
    schema: [
      {
        type: "object",
        properties: {
          minAssertions: { type: "integer", minimum: 1 },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      missingAssertion:
        "This test has {{actions}} actions and {{assertions}} assertions, fewer than {{minAssertions}}. Check the outcome with expect() or .should(), or add your assertion helpers to settings.atium.assertFunctionNames.",
    },
  },
  defaultOptions: [REQUIRE_ASSERTION_DEFAULTS],
  create() {
    throw new Error("not implemented");
  },
});
