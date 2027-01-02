import { describe, expect, it } from "vitest";
import { parseSource } from "../../test/parse.js";
import { createRuleTester } from "../../test/rule-tester.js";
import { actionOf } from "../syntax/actions.js";
import { noFocusedTest } from "./no-focused-test.js";
import { noHardcodedSecret } from "./no-hardcoded-secret.js";
import { preferWebFirstAssertion } from "./prefer-web-first-assertion.js";
import { requireAssertion } from "./require-assertion.js";

// Rule-level effect of the spellings of 03-linter.md §11.3.1: a template key
// and `x<T>` are read like the plain spelling.

/** 16 distinct code points: H = 4 >= 3.5. */
const HIGH = "k9Vq2LmZ7xR4pT8w";

function focused(code: string, [column, endColumn]: readonly [number, number], output: string) {
  return {
    code,
    output: null,
    errors: [
      {
        messageId: "focused" as const,
        data: { kind: "test" },
        column,
        endColumn,
        suggestions: [{ messageId: "removeOnly" as const, output }],
      },
    ],
  };
}

describe("no-focused-test with other spellings", () => {
  createRuleTester().run("no-focused-test", noFocusedTest, {
    valid: ['test[`${"only"}`]("t", () => {});'],
    invalid: [
      focused('test[`only`]("t", () => {});', [6, 12], 'test("t", () => {});'),
      focused('(test.only<F>)("t", () => {});', [7, 11], '(test<F>)("t", () => {});'),
      focused('test.only<F>?.("t", () => {});', [6, 10], 'test<F>?.("t", () => {});'),
    ],
  });
});

describe("prefer-web-first-assertion with template keys", () => {
  createRuleTester().run("prefer-web-first-assertion", preferWebFirstAssertion, {
    valid: [],
    invalid: [
      {
        code: 'expect(await page.locator("a")[`isVisible`]()).toBe(true);',
        output: 'await expect(page.locator("a")).toBeVisible();',
        errors: [{ messageId: "preferWebFirst" }],
      },
      {
        code: 'expect(await page.locator("a").isVisible())[`not`][`toBe`](true);',
        output: 'await expect(page.locator("a")).not.toBeVisible();',
        errors: [{ messageId: "preferWebFirst" }],
      },
    ],
  });
});

describe("no-hardcoded-secret with a template key", () => {
  createRuleTester().run("no-hardcoded-secret", noHardcodedSecret, {
    valid: [],
    invalid: [
      {
        code: `config[\`token\`] = "${HIGH}";`,
        errors: [{ messageId: "secretValue", data: { name: "token" } }],
      },
    ],
  });
});

describe("require-assertion with an imported Page Object that has type arguments", () => {
  createRuleTester().run("require-assertion", requireAssertion, {
    valid: [
      `import { test } from "@playwright/test";
       import { LoginPage } from "./login-page";
       test("t", async ({ page }) => { await new (LoginPage<F>)(page).open(); });`,
    ],
    invalid: [],
  });
});

describe("actionOf with a wrapped or escaped key", () => {
  it.each([
    'page["click" as const]("#x")',
    'page[<const>"click"]("#x")',
    'page[`cl\\u0069ck`]("#x")',
    '(page<F>).click("#x")',
  ])("recognizes %s as a Playwright click", (code) => {
    const call = parseSource(code).call(code);

    const action = actionOf(call);

    expect(action).toMatchObject({ name: "click", framework: "playwright" });
  });
});
