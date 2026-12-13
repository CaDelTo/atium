import { counted, cy, lines, missing, passes, pw } from "../../test/require-assertion.js";
import { createRuleTester } from "../../test/rule-tester.js";
import { requireAssertion } from "./require-assertion.js";

const CLICK = 'await page.click("#save");';
const EXPECT = 'await expect(page).toHaveURL("/");';
const HELPER_IMPORT = 'import { setup } from "./helpers";';
const POM_IMPORT = 'import { LoginPage } from "./pages/login";';
const ASSERTING_FN = "function check() { expect(1).toBe(1); }";

/** A test per index, alternating a missing and a present assertion. */
const manyTests = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    pw(i % 2 === 0 ? CLICK : `${CLICK} ${EXPECT}`, `test ${String(i)}`),
  ).join("\n");

createRuleTester().run("require-assertion", requireAssertion, {
  valid: [
    // An IIFE is the test's own code: its expect counts once.
    passes(pw(`${CLICK} await (async () => { ${EXPECT} })();`)),
    // A recursive helper with an assertion counts as one assertion.
    passes(
      lines(
        "async function check(page) { await expect(page).toHaveURL('/'); await check(page); }",
        pw(`${CLICK} await check(page);`),
      ),
    ),
    // TypeScript wrappers and `?.` do not hide a same-file helper.
    passes(
      lines(
        "const check = async (page) => { await expect(page).toHaveURL('/'); };",
        pw(`${CLICK} await (check as F)(page);`),
      ),
    ),
    passes(lines(ASSERTING_FN, pw(`${CLICK} check!();`))),
    // ... nor an imported helper or Page Object.
    passes(lines(HELPER_IMPORT, pw(`${CLICK} (setup as F)(page);`))),
    passes(lines(HELPER_IMPORT, pw(`${CLICK} setup!(page);`))),
    passes(lines(POM_IMPORT, "const login = new LoginPage();", pw(`${CLICK} login?.open();`))),
    passes(
      lines(POM_IMPORT, "const login = new LoginPage();", pw(`${CLICK} (login as P).open();`)),
    ),
    // Exported helpers of the same file are helpers.
    passes(lines(`export ${ASSERTING_FN}`, pw(`${CLICK} check();`))),
    passes(lines("export const check = () => { expect(1).toBe(1); };", pw(`${CLICK} check();`))),
    // A helper imported in a step leaves the whole test to E2E006b.
    passes(
      lines(HELPER_IMPORT, pw(`await test.step("s", async () => { ${CLICK} await setup(); });`)),
    ),
    // The outer test has its own assertion; the inner one is exempted by its imported helper.
    passes(
      lines(
        HELPER_IMPORT,
        'test("outer", async ({ page }) => {',
        `  ${EXPECT}`,
        `  ${CLICK}`,
        `  test("inner", async ({ page }) => { ${CLICK} await setup(); });`,
        "});",
      ),
    ),
    // Cypress chains.
    passes(cy('cy.get("a").should("be.visible").and("have.text", "x");'), { minAssertions: 2 }),
    passes(cy('cy.get("a").and("be.visible");')),
    passes(cy('cy.contains("x").click();'), { assertFunctionNames: ["contains"] }),
    // Files without tests, and module-level code, are never reported.
    passes(""),
    passes("const x = 1;"),
    passes(
      lines(
        'page.click("a"); expect(1).toBe(1); helper();',
        "function helper() { expect(2).toBe(2); }",
      ),
    ),
    // The directive on the line before the test hides the report.
    passes(`// eslint-disable-next-line @rule-tester/require-assertion\n${pw(CLICK)}`),
    // A callback that is not a literal function is not measured.
    passes('test("t", fn);'),
    // Odd chains do not throw.
    passes(
      lines(
        "class A { helper() { expect(1).toBe(1); } run() { this.helper(); } }",
        pw(`${CLICK} ${EXPECT} new (getClass())().open(); (await x).click();`),
      ),
    ),
  ],
  invalid: [
    // The IIFE does not count twice: one expect is one assertion, so minAssertions 2 reports.
    missing(pw(`${CLICK} await (async () => { ${EXPECT} })();`), [counted(1, 1)], {
      minAssertions: 2,
    }),
    // A function declared inside the test is its own code: calling it does not count again.
    missing(
      pw(`const check = async () => { ${EXPECT} }; ${CLICK} await check();`),
      [counted(1, 1)],
      { minAssertions: 2 },
    ),
    // An overloaded helper resolves to the signature with a body.
    missing(
      lines(
        "function check(page: Page): Promise<void>;",
        "function check(page: Page, name: string): Promise<void>;",
        `async function check(page: Page, name?: string) { ${EXPECT} }`,
        pw(`${CLICK} await check(page);`),
      ),
      [counted(1, 1)],
      { minAssertions: 2 },
    ),
    // A recursive helper counts once per call, not once per recursion.
    missing(
      lines(
        "async function check(page) { await expect(page).toHaveURL('/'); await check(page); }",
        pw(`${CLICK} await check(page);`),
      ),
      [counted(1, 1)],
      { minAssertions: 2 },
    ),
    // The scope wins: a local function or a parameter shadows the helper with the assertion.
    missing(lines(ASSERTING_FN, pw(`const check = () => {}; ${CLICK} check();`)), [counted(1)]),
    missing(
      lines(
        ASSERTING_FN,
        'test("t", async ({ page }, check) => { await page.click("a"); check(); });',
      ),
      [counted(1)],
    ),
    // An imported helper called in a hook or at module level does not exempt the tests.
    missing(
      lines(
        HELPER_IMPORT,
        "test.beforeEach(async () => { await setup(); });",
        "setup();",
        pw(CLICK),
      ),
      [counted(1)],
    ),
    // An imported helper in a nested test only exempts that test.
    missing(
      lines(
        HELPER_IMPORT,
        'test("outer", async ({ page }) => {',
        `  ${CLICK}`,
        `  test("inner", async ({ page }) => { ${CLICK} await setup(); });`,
        "});",
      ),
      [counted(1, 0, "outer")],
    ),
    // A type-only import that is never called leaves the test reported.
    missing(lines('import type { Opts } from "./h";', pw(CLICK)), [counted(1)]),
    // An expression-bodied callback is reported on its header.
    {
      code: 'test("t", async ({ page }) => page.click("#a"));',
      output: null,
      errors: [
        {
          messageId: "missingAssertion",
          data: { actions: "1", assertions: "0", minAssertions: "1" },
          line: 1,
          column: 11,
          endLine: 1,
          endColumn: 31,
          suggestions: [],
        },
      ],
    },
    // Odd syntax does not throw and is not a helper.
    missing(pw(`${CLICK} new (getClass())().open();`), [counted(1)]),
    missing(pw(`${CLICK} (await x).open();`), [counted(1)]),
    missing(
      lines("class A { helper() { expect(1).toBe(1); } run() { this.helper(); } }", pw(CLICK)),
      [counted(1)],
    ),
    // `cy.contains()` is an action and, listed in assertFunctionNames, an assertion too.
    missing(cy('cy.contains("x");'), [counted(1, 1)], {
      assertFunctionNames: ["contains"],
      minAssertions: 2,
    }),
    // Unicode titles, astral characters included.
    missing(pw(CLICK, "inicia sesión 日本語"), [counted(1, 0, "inicia sesión 日本語")]),
    missing(`${pw(CLICK, "🚀 launch")}\n${pw(CLICK, "ok")}`, [
      counted(1, 0, "🚀 launch"),
      counted(1, 0, "ok"),
    ]),
    // Many tests: findings follow source order.
    missing(
      manyTests(40),
      Array.from({ length: 20 }, (_, i) => counted(1, 0, `test ${String(i * 2)}`)),
    ),
  ],
});
