import { ruleDocsUrl } from "@atium/core/pure";
import { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import {
  counted,
  cy,
  DESIGN_MIN_ASSERTIONS,
  lines,
  missing,
  passes,
  pw,
} from "../../test/require-assertion.js";
import { createRuleTester } from "../../test/rule-tester.js";
import { REQUIRE_ASSERTION_DEFAULTS } from "../defaults.js";
import { createPlugin } from "../plugin.js";
import { requireAssertion, RULE_REQUIRE_ASSERTION } from "./require-assertion.js";

const CLICK = 'await page.click("#save");';
const VISIBLE = 'await expect(page.locator(".toast")).toBeVisible();';
const LOGIN_PAGE = 'import { LoginPage } from "./pages/login";';

/** Lints a Playwright test with one action and no assertion, with this rule at `options`. */
function lint(options: unknown) {
  const linter = new Linter({ configType: "flat", cwd: process.cwd() });
  return linter.verify(
    pw(CLICK),
    [
      {
        files: ["**/*.js"],
        languageOptions: { ecmaVersion: "latest", sourceType: "module" },
        plugins: { atium: createPlugin({ "require-assertion": requireAssertion }) },
        rules: { "atium/require-assertion": ["warn", options] },
      },
    ],
    "a.js",
  );
}

/** Two nested Playwright tests: `outer` holds `outerBody`, then `inner` with `innerBody`. */
const nested = (outerBody: string, innerBody: string) =>
  lines(
    'test("outer", async ({ page }) => {',
    `  ${outerBody}`,
    `  test("inner", async ({ page }) => { ${innerBody} });`,
    "});",
  );

describe("AC-1: require-assertion meta and options", () => {
  it("AC-1: meta.docs carries the E2E006 catalog entry of §11.8, with no autofix or suggestion (passes with the stub; the red comes from the RuleTester cases)", () => {
    const { meta } = requireAssertion;

    expect(RULE_REQUIRE_ASSERTION).toBe("E2E006");
    expect(meta.docs).toMatchObject({
      code: "E2E006",
      severity: "warning",
      category: "assertions",
      confidence: "medium",
      source: "rule",
      recommended: true,
    });
    expect(meta.docs?.url).toBe(ruleDocsUrl("E2E006"));
    expect(meta.fixable).toBeUndefined();
    expect(meta.hasSuggestions).toBeUndefined();
  });

  it("AC-1: REQUIRE_ASSERTION_DEFAULTS holds the 1 assertion of §11.3 (passes with the stub; the cases without options check that the rule applies it)", () => {
    expect(REQUIRE_ASSERTION_DEFAULTS).toEqual({ minAssertions: DESIGN_MIN_ASSERTIONS });
  });

  it.each([
    { name: "a zero minAssertions", options: { minAssertions: 0 } },
    { name: "a fractional minAssertions", options: { minAssertions: 1.5 } },
    { name: "a string minAssertions", options: { minAssertions: "1" } },
    { name: "an unknown key", options: { minAssertions: 1, maxAssertions: 3 } },
  ])(
    "AC-1: rejects $name in the options, since minAssertions is an integer ≥ 1 (passes with the stub's schema)",
    ({ options }) => {
      expect(() => lint(options)).toThrow(/require-assertion/u);
    },
  );

  it("AC-1: accepts minAssertions 1 and reports the test without assertions", () => {
    expect(lint({ minAssertions: 1 })).toHaveLength(1);
  });
});

describe("AC-1: require-assertion in Playwright and Cypress", () => {
  createRuleTester().run("require-assertion", requireAssertion, {
    valid: [
      // expect, expect.soft and expect.poll count as an assertion (§11.3.1).
      pw(`${CLICK} ${VISIBLE}`),
      pw(`${CLICK} await expect.soft(page.locator(".toast")).toHaveText("Saved");`),
      pw(`${CLICK} await expect.poll(() => page.locator(".row").count()).toBe(3);`),
      // .should() and .and() count, each one.
      cy('cy.get("#save").click(); cy.get(".toast").should("be.visible");'),
      cy('cy.get("#save").click().and("have.class", "active");'),
      passes(cy('cy.get("#save").click().should("be.visible").and("have.class", "active");'), {
        minAssertions: 2,
      }),
      // assertFunctionNames: a glob on the identifier, or on the property of a method call.
      passes(pw(`${CLICK} await verifySaved(page);`), { assertFunctionNames: ["verify*"] }),
      passes(
        'test("t", async ({ page, loginPage }) => { await page.click("#login"); await loginPage.verifyLoggedIn(); });',
        { assertFunctionNames: ["verify*"] },
      ),
      // Requested in #58: cy.contains() as an assertion through assertFunctionNames.
      passes(cy('cy.visit("/"); cy.get("#save").click(); cy.contains("Saved");'), {
        assertFunctionNames: ["contains"],
      }),
      // A test without actions is not reported.
      pw("const title = await page.title(); console.log(title);"),
      cy(""),
      // An assertion inside test.step counts for the test.
      pw(`${CLICK} await test.step("check", async () => { ${VISIBLE} });`),
      // An assertion in a local function written in the test counts.
      pw(`const check = async () => { ${VISIBLE} }; ${CLICK} await check();`),
      // Actions in hooks or outside every test have no test (§11.3.1, "Estructura").
      'test.beforeEach(async ({ page }) => { await page.goto("/"); await page.click("#login"); });',
      'beforeEach(() => { cy.visit("/"); cy.get("#login").click(); });',
      lines('await page.goto("/");', 'await page.click("a");', 'cy.visit("/");'),
      // §11.3 "does not detect": a call to an imported helper is left to E2E006b.
      lines(
        'import { openOrderHistory } from "./helpers";',
        pw('await page.goto("/"); await openOrderHistory(page);'),
      ),
      lines('import login from "./login";', pw(`await login(page); ${CLICK}`)),
      lines(
        'import * as helpers from "./helpers";',
        pw(`await helpers.orders.open(page); ${CLICK}`),
      ),
      // Any module that is not the framework's: bare packages and node: too.
      lines(
        'import { faker } from "@faker-js/faker";',
        pw('await page.fill("#name", faker.person.fullName());'),
      ),
      lines('import path from "node:path";', pw('await page.goto(path.join("/", "orders"));')),
      lines(
        'import { checkToast } from "../support/checks";',
        cy('cy.get("#save").click(); checkToast();'),
      ),
      // A variable whose init is new X() with X imported (a Page Object), in the test or a describe.
      lines(LOGIN_PAGE, pw(`const login = new LoginPage(page); ${CLICK} await login.open();`)),
      lines(
        LOGIN_PAGE,
        'test.describe("d", () => {',
        "const login = new LoginPage();",
        pw(`${CLICK} await login.open();`),
        "});",
      ),
      // Only the init counts: a reassignment does not change it.
      lines(
        LOGIN_PAGE,
        pw(
          `let login = new LoginPage(page); login = new Other(page); ${CLICK} await login.open();`,
        ),
      ),
      // X may be the root of a chain, and TypeScript wrappers are looked through.
      lines(
        'import * as pages from "./pages";',
        pw(`const login = new pages.LoginPage(page); ${CLICK} await login.open();`),
      ),
      lines(
        LOGIN_PAGE,
        pw(
          `const login = new LoginPage(page) as LoginPage; ${CLICK} await (login as LoginPage).open();`,
        ),
      ),
      // new X(...) directly as the root of the call.
      lines(LOGIN_PAGE, pw(`${CLICK} await new LoginPage(page).open();`)),
    ],
    invalid: [
      // A Playwright test with actions and no assertion.
      missing(pw(`await page.goto("/"); ${CLICK}`), [counted(2)]),
      // Cypress: get and click are two actions; no .should().
      missing(cy('cy.get("#save").click();'), [counted(2)]),
      missing('it("t", function () { cy.visit("/"); });', [counted(1)]),
      // Without assertFunctionNames, cy.contains() is an action, not an assertion (§11.3.1, #58).
      missing(cy('cy.visit("/"); cy.contains("Saved");'), [counted(2)]),
      // A call both action and assertion counts in both (§11.3.1, E2E006, decided in #58).
      missing(cy('cy.contains("Saved");'), [counted(1, 1)], {
        minAssertions: 2,
        assertFunctionNames: ["contains"],
      }),
      // assertFunctionNames matches the whole name.
      missing(pw(`${CLICK} await verifySaved(page);`), [counted(1)], {
        assertFunctionNames: ["verify"],
      }),
      // Fewer than minAssertions: expect counts once, whatever its matchers.
      missing(pw(`${CLICK} ${VISIBLE}`), [counted(1, 1)], { minAssertions: 2 }),
      missing(cy('cy.get("#save").click().should("be.visible");'), [counted(2, 1)], {
        minAssertions: 2,
      }),
      // An assertion in a hook does not count for the test.
      missing(
        lines(
          'test.describe("d", () => {',
          'test.beforeEach(async ({ page }) => { await expect(page).toHaveTitle("Home"); });',
          pw(CLICK),
          "});",
        ),
        [counted(1)],
      ),
      missing(
        lines('beforeEach(() => { cy.get("h1").should("be.visible"); });', cy('cy.visit("/");')),
        [counted(1)],
      ),
      // Actions inside test.step count for the test.
      missing(pw('await test.step("s", async () => { await page.fill("#a", "x"); });'), [
        counted(1),
      ]),
      // Each test counts its own, in a describe and a context.
      missing(
        lines(
          'describe("d", () => { context("c", () => {',
          cy('cy.visit("/");', "t1"),
          cy('cy.get("a").should("exist");', "t2"),
          cy("cy.reload();", "t3"),
          "}); });",
        ),
        [counted(1, 0, "t1"), counted(1, 0, "t3")],
      ),
      // A nested test keeps its own actions and assertions.
      missing(nested(CLICK, `${CLICK} ${VISIBLE}`), [counted(1, 0, "outer")]),
      missing(nested(`${CLICK} ${VISIBLE}`, CLICK), [counted(1, 0, "inner")]),
      // Declarations and expect are not imported helpers, even from a fixtures file.
      missing(lines('import { test } from "./fixtures";', pw(`test.slow(); ${CLICK}`)), [
        counted(1),
      ]),
      missing(
        lines(
          'import { test, expect } from "./fixtures";',
          pw(`const soft = expect.configure({ soft: true }); ${CLICK}`),
        ),
        [counted(1)],
      ),
      // Imports of the framework's modules, exact or a subpath, are not helpers.
      missing(
        lines(
          'import { chromium, test } from "@playwright/test";',
          pw(`const browser = await chromium.launch(); ${CLICK}`),
        ),
        [counted(1)],
      ),
      missing(
        lines('import { mount } from "cypress/react";', cy('mount(); cy.get("a").click();')),
        [counted(2)],
      ),
      // Methods of a fixture received by parameter are not resolved.
      missing(
        'test("t", async ({ page, loginPage }) => { await loginPage.open(); await page.click("#save"); });',
        [counted(1)],
      ),
      // new X() with X declared in the file is not an imported Page Object.
      missing(
        lines("class LoginPage { open() {} }", pw(`await new LoginPage(page).open(); ${CLICK}`)),
        [counted(1)],
      ),
      missing(
        lines(
          "class LoginPage { open() {} }",
          pw(`const login = new LoginPage(page); await login.open(); ${CLICK}`),
        ),
        [counted(1)],
      ),
      // A variable without init, assigned in a hook, is not a Page Object.
      missing(
        lines(
          LOGIN_PAGE,
          "let login;",
          "test.beforeEach(async ({ page }) => { login = new LoginPage(page); });",
          pw(`await login.open(); ${CLICK}`),
        ),
        [counted(1)],
      ),
      // Nor is a destructured one.
      missing(
        lines(LOGIN_PAGE, pw(`const { open } = new LoginPage(page); await open(); ${CLICK}`)),
        [counted(1)],
      ),
    ],
  });
});
