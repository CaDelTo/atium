import { describe } from "vitest";
import { counted, cy, lines, missing, passes, pw } from "../../test/require-assertion.js";
import { createRuleTester } from "../../test/rule-tester.js";
import { requireAssertion } from "./require-assertion.js";

const VISIBLE = 'await expect(page.locator(".toast")).toBeVisible();';
/** A Playwright test that clicks and then calls `checkSaved(page)`. */
const CALLS_CHECK = pw('await page.click("#save"); await checkSaved(page);');

/** A file with the given declarations and then {@link CALLS_CHECK}. */
const callsCheck = (...declarations: readonly string[]) => lines(...declarations, CALLS_CHECK);

describe("AC-2: require-assertion follows helpers of the same file one level deep", () => {
  createRuleTester().run("require-assertion", requireAssertion, {
    valid: [
      // A function declaration with an expect.
      callsCheck(`async function checkSaved(page) { ${VISIBLE} }`),
      // A const arrow, and a const function expression.
      callsCheck(`const checkSaved = async (page) => { ${VISIBLE} };`),
      callsCheck(`const checkSaved = async function (page) { ${VISIBLE} };`),
      // Declared after the test.
      lines(CALLS_CHECK, `async function checkSaved(page) { ${VISIBLE} }`),
      lines(CALLS_CHECK, `const checkSaved = async (page) => { ${VISIBLE} };`),
      // The assertion inside a function nested in the helper, at any depth.
      callsCheck(
        'function checkSaved(page) { ["#a", "#b"].forEach((id) => { expect(page.locator(id)).toBeVisible(); }); }',
      ),
      callsCheck(
        "function checkSaved(page) { return () => { [1].forEach(() => { expect(page).toBeDefined(); }); }; }",
      ),
      // TypeScript wrappers around the init are looked through.
      callsCheck(
        "type Check = (page: unknown) => Promise<void>;",
        `const checkSaved = (async (page) => { ${VISIBLE} }) as Check;`,
      ),
      // A helper declared in a describe, not only at module level.
      lines(
        'test.describe("d", () => {',
        `const checkSaved = async (page) => { ${VISIBLE} };`,
        CALLS_CHECK,
        "});",
      ),
      // Cypress: a helper with .should().
      lines(
        'function shouldShowToast() { cy.get(".toast").should("be.visible"); }',
        cy('cy.get("#save").click(); shouldShowToast();'),
      ),
      // A helper whose assertion is an assertFunctionNames call.
      passes(callsCheck("function checkSaved(page) { verifyToast(page); }"), {
        assertFunctionNames: ["verify*"],
      }),
      // Each call counts one: two calls reach minAssertions 2.
      passes(
        lines(
          `async function checkSaved(page) { ${VISIBLE} }`,
          pw('await page.click("#save"); await checkSaved(page); await checkSaved(page);'),
        ),
        { minAssertions: 2 },
      ),
    ],
    invalid: [
      // Two levels: a helper that only calls another helper with an expect does not count.
      missing(
        callsCheck(
          `async function expectSaved(page) { ${VISIBLE} }`,
          "async function checkSaved(page) { await expectSaved(page); }",
        ),
        [counted(1)],
      ),
      missing(
        lines(
          'function shouldShowToast() { cy.get(".toast").should("be.visible"); }',
          "function checkSaved() { shouldShowToast(); }",
          cy('cy.get("#save").click(); checkSaved();'),
        ),
        [counted(2)],
      ),
      // A helper without assertions; its actions do not count for the test either.
      missing(callsCheck('async function checkSaved(page) { await page.fill("#a", "x"); }'), [
        counted(1),
      ]),
      // A call counts one, however many assertions the helper has.
      missing(
        callsCheck(`async function checkSaved(page) { ${VISIBLE} ${VISIBLE} ${VISIBLE} }`),
        [counted(1, 1)],
        { minAssertions: 2 },
      ),
      // Only the init counts: an assertion in a reassigned function does not.
      missing(
        callsCheck(
          "let checkSaved = async (page) => {};",
          `checkSaved = async (page) => { ${VISIBLE} };`,
        ),
        [counted(1)],
      ),
      // Methods of objects and classes of the file are not resolved.
      missing(
        lines(
          `const checks = { saved: async (page) => { ${VISIBLE} } };`,
          pw('await page.click("#save"); await checks.saved(page);'),
        ),
        [counted(1)],
      ),
      missing(
        lines(
          `class Checks { static async saved(page) { ${VISIBLE} } }`,
          pw('await page.click("#save"); await Checks.saved(page);'),
        ),
        [counted(1)],
      ),
    ],
  });
});
