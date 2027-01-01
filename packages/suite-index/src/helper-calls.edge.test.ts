import { describe, expect, it } from "vitest";
import { parseSource } from "../test/source.js";
import { extractFileIndex } from "./extract-file-index.js";
import type { IndexedHelperCall } from "./file-index.js";

// Expected values: docs/design/03-linter.md §11.4 (`helperCalls`) and §11.3.1.

const IMPORTS = 'import { LoginPage, CartPage } from "./pages";';

function helperCallsOf(...lines: readonly string[]): readonly IndexedHelperCall[] {
  const source = [IMPORTS, ...lines].join("\n");
  const options = { assertFunctionNames: [], i18n: false };
  return extractFileIndex(parseSource(source), source, options).helperCalls;
}

const inTest = (body: string): string => `it("works", () => { ${body} });`;

function call(
  target: string | null,
  member: string | null,
  overrides: Partial<IndexedHelperCall> = {},
): IndexedHelperCall {
  return { target, member, kind: "helper", test: 0, helper: null, ...overrides };
}

const withPage = (body: string): string => inTest(`const p = new LoginPage(); ${body}`);

const FILL = "function fill(a: string): void; function fill(a: unknown) {}";
const outside = { test: null };
const inHelper = (helper: number): Partial<IndexedHelperCall> => ({ test: null, helper });

describe("extractFileIndex helperCalls edge cases", () => {
  it.each<[string, string, IndexedHelperCall]>([
    ["an overloaded function", `${FILL} ${inTest("fill('a');")}`, call("fill", null)],
    [
      "an exported overloaded function",
      `export function fill(a: string): void; export function fill(a: unknown) {} ${inTest("fill('a');")}`,
      call("fill", null),
    ],
    [
      "an overloaded function of a describe",
      `describe("d", () => { ${FILL} ${inTest("fill('a');")} });`,
      call(null, null),
    ],
    [
      "a helper of a nested describe",
      `describe("a", () => { describe("b", () => { const fill = () => {}; ${inTest("fill();")} }); });`,
      call(null, null),
    ],
    [
      "a function declared in an if of the module",
      "if (process.env.CI) { function fill() {} fill(); }",
      call(null, null, outside),
    ],
    ["a non-null instance", withPage("p!.open();"), call("LoginPage", "open")],
    ["a cast instance", withPage("(p as LoginPage).open();"), call("LoginPage", "open")],
    ["an optional instance", withPage("p?.open();"), call("LoginPage", "open")],
    ["a computed member of an instance", withPage("p[name]();"), call(null, null)],
    [
      "a computed member of this",
      "class Menu { open() { this[name](); } }",
      call(null, null, inHelper(0)),
    ],
    [
      "this in a static member",
      "class Menu { static create() { this.build(); } }",
      call("Menu", "build", inHelper(0)),
    ],
    [
      "this in an arrow property",
      "class Menu { open = () => this.close(); }",
      call("Menu", "close", inHelper(0)),
    ],
    [
      "this in a default exported class",
      "export default class Menu { open() { this.close(); } }",
      call("Menu", "close", inHelper(0)),
    ],
    [
      "a component assigned after other statements of the constructor",
      "class Menu { header: CartPage; constructor(page) { this.page = page; this.header = new CartPage(page); } open() { this.header.open(); } }",
      call("CartPage", "open", inHelper(0)),
    ],
    [
      "a component of a class with constructor overloads",
      "class Menu { constructor(a: string); constructor(a: unknown) { this.header = new CartPage(); } open() { this.header.open(); } }",
      call("CartPage", "open", inHelper(0)),
    ],
    [
      "a component created with a wrapper in a property",
      "class Menu { header = new CartPage()!; open() { this.header.open(); } }",
      call("CartPage", "open", inHelper(0)),
    ],
    [
      "a component cast in the constructor",
      "class Menu { constructor() { this.header = new CartPage() as CartPage; } open() { this.header.open(); } }",
      call("CartPage", "open", inHelper(0)),
    ],
    [
      "a component that is null until the constructor creates it",
      "class Menu { header: CartPage | null = null; constructor() { this.header = new CartPage(); } open() { this.header.open(); } }",
      call("CartPage", "open", inHelper(0)),
    ],
    [
      "a component under a string key",
      'class Menu { "header" = new CartPage(); open() { this.header.open(); } }',
      call("CartPage", "open", inHelper(0)),
    ],
    [
      "a private component",
      "class Menu { #header = new CartPage(); open() { this.#header.open(); } }",
      call("CartPage", "open", inHelper(0)),
    ],
    [
      "a private method",
      "class Menu { #close() {} open() { this.#close(); } }",
      call("Menu", "#close", inHelper(0)),
    ],
    [
      "a function of a loop inside a describe",
      `describe("d", () => { [1].forEach(() => { const fill = () => {}; ${inTest("fill();")} }); });`,
      call(null, null),
    ],
  ])("indexes the call to %s", (_name, code, expected) => {
    expect(helperCallsOf(code)).toEqual([expected]);
  });

  it.each<[string, string]>([
    [
      "this in a method of an object literal inside a class",
      "class Menu { open() { const o = { run() { this.close(); } }; } }",
    ],
    [
      "this in a class declared inside a function",
      "function make() { class Menu { open() { this.close(); } } }",
    ],
    [
      "a component nobody creates, without a constructor",
      "class Menu { header: CartPage; open() { this.header.open(); } }",
    ],
    [
      "a chain on a property that is not a component",
      'class Menu { constructor(page) { this.page = page; } open() { this.page.locator("a").count(); } }',
    ],
    [
      "a private property that is not a component",
      'class Menu { #page; constructor(page) { this.#page = page; } open() { this.#page.locator("a"); } }',
    ],
    [
      "a function of a loop inside a test",
      inTest("[1].forEach(() => { const f = () => {}; f(); });"),
    ],
  ])("leaves out the calls to %s", (_name, code) => {
    expect(helperCallsOf(code)).toEqual([]);
  });

  it("indexes only the Page Object call of a Cypress spec", () => {
    const code = `const loginPage = new LoginPage(); ${inTest('cy.get("a").click(); loginPage.visit();')}`;

    expect(helperCallsOf(code)).toEqual([call("LoginPage", "visit")]);
  });
});
