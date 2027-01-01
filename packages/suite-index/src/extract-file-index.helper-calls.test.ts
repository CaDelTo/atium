import { describe, expect, it } from "vitest";
import { parseSource, playwrightSpec } from "../test/source.js";
import { extractFileIndex } from "./extract-file-index.js";
import type { FileIndex, IndexedHelperCall } from "./file-index.js";
import { FileIndexSchema } from "./file-index.js";

// Expected values: docs/design/03-linter.md §11.4, `helperCalls`.

function indexOfSource(source: string): FileIndex {
  return extractFileIndex(parseSource(source), source, {
    framework: "playwright",
    assertFunctionNames: ["verify*"],
    i18n: false,
  });
}

/** Indexes a Playwright file that imports helpers and has the given lines. */
function indexOf(...lines: readonly string[]): FileIndex {
  return indexOfSource(
    playwrightSpec(
      'import { request } from "@playwright/test";',
      'import { login, titleFor, LoginPage, CartPage } from "./helpers";',
      'import * as pages from "./pages";',
      ...lines,
    ),
  );
}

/** A test with the given body. */
function testWith(body: string): string {
  return `test("works", async ({ page, cartPage }) => { ${body} });`;
}

/** A helper call made by the first test of the file, unless overridden. */
function call(
  target: string | null,
  member: string | null,
  overrides: Partial<IndexedHelperCall> = {},
): IndexedHelperCall {
  return { target, member, kind: "helper", test: 0, helper: null, ...overrides };
}

const loginCall = call("login", null);
const unknownCall = call(null, null);
const loginOutsideTests = call("login", null, { test: null });

describe("extractFileIndex helperCalls", () => {
  it.each<[string, string, string, string | null, string | null]>([
    ["an imported function", "", "await login(page);", "login", null],
    ["a function of the module", "function fill() {}", "fill();", "fill", null],
    ["an arrow function of the module", "const fill = () => {};", "fill();", "fill", null],
    ["a namespace member", "", "await pages.login(page);", "pages", "login"],
    ["a static method of an import", "", "LoginPage.create(page);", "LoginPage", "create"],
    ["a static method of the module", "class Menu {}", "Menu.create();", "Menu", "create"],
    [
      "a Page Object in a variable of the test",
      "",
      "const p = new LoginPage(page); await p.open();",
      "LoginPage",
      "open",
    ],
    [
      "a Page Object in a variable of the module",
      "const p = new LoginPage();",
      "await p.open();",
      "LoginPage",
      "open",
    ],
    [
      "a Page Object whose class is in the module",
      "class Menu {}",
      "const menu = new Menu(); menu.open();",
      "Menu",
      "open",
    ],
    [
      "a Page Object whose class is in a namespace",
      "",
      "const p = new pages.LoginPage(page); await p.open();",
      "pages.LoginPage",
      "open",
    ],
    [
      "a component of a Page Object",
      "",
      "const p = new LoginPage(page); await p.header.open();",
      "LoginPage",
      "header.open",
    ],
    ["a new Page Object", "", "await new LoginPage(page).open();", "LoginPage", "open"],
    ["a computed member", "", "await pages[page.name]();", null, null],
  ])("indexes a call to %s", (...[, moduleCode, body, target, member]) => {
    expect(indexOf(moduleCode, testWith(body)).helperCalls).toEqual([call(target, member)]);
  });

  it("indexes a call to a function declared in a describe without a target", () => {
    const suite = `test.describe("cart", () => { function fill() {} ${testWith("fill();")} });`;

    expect(indexOf(suite).helperCalls).toEqual([unknownCall]);
  });

  it("indexes a chained call without a target, besides the call it is chained to", () => {
    // Act
    const { helperCalls } = indexOf(testWith("login(page).submit();"));

    // Assert: both start at the same position, so §11.4 does not order them.
    expect(helperCalls).toHaveLength(2);
    expect(helperCalls).toEqual(expect.arrayContaining([loginCall, unknownCall]));
  });

  it.each<[string, string, string, string]>([
    ["its own method", "open() { this.close(); }", "Menu", "close"],
    [
      "its own method inside an arrow function",
      "open() { [1].forEach(() => this.close()); }",
      "Menu",
      "close",
    ],
    [
      "a component created in a property",
      "header = new CartPage(); open() { this.header.open(); }",
      "CartPage",
      "open",
    ],
    [
      "a component created in the constructor",
      "constructor(page) { this.header = new CartPage(page); } open() { this.header.open(); }",
      "CartPage",
      "open",
    ],
  ])("indexes the call of a class member to %s", (...[, members, target, member]) => {
    const expected = call(target, member, { test: null, helper: 0 });

    expect(indexOf(`class Menu { ${members} }`).helperCalls).toEqual([expected]);
  });

  it.each<[IndexedHelperCall["kind"], string, string, string]>([
    ["action", "await p.goto();", "LoginPage", "goto"],
    ["assertion", "await p.verifyTotal();", "LoginPage", "verifyTotal"],
    ["helper", 'p.getBySku("42");', "LoginPage", "getBySku"],
    ["helper", 'login.locator("#a");', "login", "locator"],
  ])("gives the kind %s to %s", (...[kind, line, target, member]) => {
    const body = `const p = new LoginPage(page); ${line}`;

    expect(indexOf(testWith(body)).helperCalls).toEqual([call(target, member, { kind })]);
  });

  it("leaves out an action without a target, but not the helper call in its chain", () => {
    expect(indexOf(testWith("await login(page).click();")).helperCalls).toEqual([loginCall]);
  });

  // The test also calls login(), which must be the only call indexed.
  it.each<[string, string, string]>([
    ["a framework import", "", "request.newContext();"],
    ["a fixture received as a parameter", "", "await cartPage.open();"],
    ["a global", "", "setTimeout(page.done, 0);"],
    [
      "a variable without init",
      "let p; test.beforeEach(() => { p = new LoginPage(); });",
      "p.open();",
    ],
    ["a variable with another init", "", "const p = page.cart; p.open();"],
    ["a destructured variable", "", "const { open } = new LoginPage(page); open();"],
    [
      "a name with several definitions",
      "var p = new LoginPage(); var p = new CartPage();",
      "p.open();",
    ],
    ["a function of the test", "", "const fill = () => {}; fill();"],
    ["a function of a hook", "test.beforeEach(() => { function fill() {} fill(); });", ""],
    ["a function of a helper", "function setUp() { const fill = () => {}; fill(); }", ""],
    ["a variable that shadows an import", "", "const titleFor = page.title; titleFor();"],
    [
      "a property that is not a new object",
      "class Menu { constructor(page) { this.page = page; } open() { this.page.goto(); this.page.show(); } }",
      "",
    ],
    [
      "this in a function that is not an arrow",
      "class Menu { open() { return function () { this.close(); }; } }",
      "",
    ],
  ])("leaves out the calls to %s", (_name, moduleCode, body) => {
    expect(indexOf(moduleCode, testWith(`${body} login();`)).helperCalls).toEqual([loginCall]);
  });

  it("leaves out test and expect imported from a fixtures file", () => {
    const source = `import { test, expect, login } from "./fixtures";
      ${testWith("test.slow(); expect.configure({}); login();")}`;

    expect(indexOfSource(source).helperCalls).toEqual([loginCall]);
  });

  it.each<[string, string, readonly IndexedHelperCall[]]>([
    [
      "the innermost test",
      `test("outer", () => { ${testWith("login();")} titleFor("x"); });`,
      [call("login", null, { test: 1 }), call("titleFor", null)],
    ],
    [
      "no test in the title of a test",
      'test(titleFor("x"), () => { login(); });',
      [call("titleFor", null, { test: null }), loginCall],
    ],
    [
      "the test that contains a step",
      testWith('await test.step("signs in", async () => { await login(page); });'),
      [loginCall],
    ],
    ["neither in a hook", "test.beforeEach(() => { login(); });", [loginOutsideTests]],
    [
      "neither in a fixture",
      "test.extend({ user: async ({}, use) => { login(); await use(1); } });",
      [loginOutsideTests],
    ],
    [
      "the helper function that contains it",
      "function first() {} function second() { login(); }",
      [{ ...loginOutsideTests, helper: 1 }],
    ],
    [
      "the class member that contains it",
      "class Menu { close() {} open = () => { login(); }; }",
      [{ ...loginOutsideTests, helper: 1 }],
    ],
  ])("assigns a call to a test or a helper: %s", (_name, code, expected) => {
    expect(indexOf(code).helperCalls).toEqual(expected);
  });

  it("gives an index with helper calls that its schema accepts", () => {
    // Act
    const index = indexOf(testWith("login(); await pages[page.name]();"));

    // Assert
    expect(index.helperCalls).toEqual([loginCall, unknownCall]);
    expect(FileIndexSchema.parse(index)).toEqual(index);
  });
});
