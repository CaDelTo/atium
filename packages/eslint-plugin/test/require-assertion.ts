import type { InvalidTestCase, TestCaseError, ValidTestCase } from "@typescript-eslint/rule-tester";
import { callbackHeader } from "./test-size.js";

/**
 * The default of E2E006, written from 03-linter.md §11.3 ("1 assertion")
 * rather than imported, so the tests check `REQUIRE_ASSERTION_DEFAULTS` too.
 */
export const DESIGN_MIN_ASSERTIONS = 1;

/** The options of `atium/require-assertion`, as a RuleTester case takes them. */
type Options = [{ readonly minAssertions: number }];

/** What the rule counts for one reported test, found in the code by its title. */
export interface CountedTest {
  /** The static title of the test, unique in the code. */
  readonly title: string;
  /** Actions written in the test. */
  readonly actions: number;
  /** Assertions written in the test, plus calls to same-file helpers with one. */
  readonly assertions: number;
}

/** What a case may set besides its code. */
export interface CaseConfig {
  /** `minAssertions`; the rule's default when left out. */
  readonly minAssertions?: number;
  /** `settings.atium.assertFunctionNames`; none when left out. */
  readonly assertFunctionNames?: readonly string[];
}

/** A valid case, with the options and settings it sets. */
export function passes(
  code: string,
  { minAssertions, assertFunctionNames }: CaseConfig = {},
): ValidTestCase<Options> {
  return {
    code,
    ...(minAssertions === undefined ? {} : { options: [{ minAssertions }] }),
    ...(assertFunctionNames === undefined ? {} : { settings: { atium: { assertFunctionNames } } }),
  };
}

/**
 * The expected `missingAssertion` error of a test: on the header of its
 * callback, like E2E005 (03-linter.md §11.3.1, E2E006), with no suggestion.
 */
export function missingAssertionError(
  code: string,
  test: CountedTest,
  minAssertions = DESIGN_MIN_ASSERTIONS,
): TestCaseError<"missingAssertion"> {
  return {
    messageId: "missingAssertion" as const,
    data: {
      actions: String(test.actions),
      assertions: String(test.assertions),
      minAssertions: String(minAssertions),
    },
    ...callbackHeader(code, test.title),
    suggestions: [],
  };
}

/** An invalid case: one `missingAssertion` error per test, in source order, no autofix. */
export function missing(
  code: string,
  tests: readonly CountedTest[],
  config: CaseConfig = {},
): InvalidTestCase<"missingAssertion", Options> {
  return {
    ...passes(code, config),
    output: null,
    errors: tests.map((test) => missingAssertionError(code, test, config.minAssertions)),
  };
}

/** A reported test titled "t" with `actions` actions and `assertions` assertions. */
export const counted = (actions: number, assertions = 0, title = "t"): CountedTest => ({
  title,
  actions,
  assertions,
});

/** The lines of a file, joined. */
export const lines = (...parts: readonly string[]): string => parts.join("\n");

/** A one-line Playwright test with the given body. */
export const pw = (body: string, title = "t"): string =>
  `test("${title}", async ({ page }) => { ${body} });`;

/** A one-line Cypress test with the given body. */
export const cy = (body: string, title = "t"): string => `it("${title}", () => { ${body} });`;
