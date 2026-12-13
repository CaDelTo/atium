import { describe, expect, it } from "vitest";
import { parseSource, playwrightSpec } from "../test/source.js";
import type { ExtractFileIndexOptions } from "./extract-file-index.js";
import { extractFileIndex } from "./extract-file-index.js";
import type { FileIndex } from "./file-index.js";

const options: ExtractFileIndexOptions = { assertFunctionNames: [], i18n: false };

function indexOf(source: string): FileIndex {
  return extractFileIndex(parseSource(source), source, options);
}

/** The module variables and files each test of the index reads and writes. */
function stateOf(index: FileIndex) {
  return index.tests.map(({ titlePath, moduleReads, moduleWrites, fileReads, fileWrites }) => ({
    titlePath,
    moduleReads,
    moduleWrites,
    fileReads,
    fileWrites,
  }));
}

describe("extractFileIndex declarations", () => {
  it("AC-1: indexes module-level functions as helpers, exported by declaration, by export { } and by export default", () => {
    // Arrange
    const source = [
      'import { expect } from "@playwright/test";',
      'import type { Page } from "@playwright/test";',
      "",
      "export async function login(page: Page) {",
      '  await page.goto("/login");',
      "  await fillCredentials(page);",
      '  await expect(page).toHaveURL("/home");',
      "}",
      "",
      "export const logout = async (page: Page) => {",
      '  await page.goto("/logout");',
      "};",
      "",
      "const seedCart = function (page: Page) {",
      '  return api.post("/cart");',
      "};",
      "",
      "function fillCredentials(page: Page) {",
      '  return page.getByLabel("email").fill("a@b.c");',
      "}",
      "",
      "const resetDb = async () => {",
      "  await db.truncate();",
      "};",
      "",
      "const retries = 3;",
      "",
      "export { seedCart };",
      "export default resetDb;",
    ].join("\n");

    // Act
    const index = indexOf(source);

    // Assert
    expect(index.helpers).toEqual([
      {
        name: "login",
        className: null,
        exported: true,
        range: { start: { line: 4, column: 8 }, end: { line: 8, column: 2 } },
        assertions: 1,
        calls: ["fillCredentials"],
      },
      {
        name: "logout",
        className: null,
        exported: true,
        range: { start: { line: 10, column: 14 }, end: { line: 12, column: 2 } },
        assertions: 0,
        calls: [],
      },
      {
        name: "seedCart",
        className: null,
        exported: true,
        range: { start: { line: 14, column: 7 }, end: { line: 16, column: 2 } },
        assertions: 0,
        calls: ["api.post"],
      },
      {
        name: "fillCredentials",
        className: null,
        exported: false,
        range: { start: { line: 18, column: 1 }, end: { line: 20, column: 2 } },
        assertions: 0,
        calls: [],
      },
      {
        name: "resetDb",
        className: null,
        exported: true,
        range: { start: { line: 22, column: 7 }, end: { line: 24, column: 2 } },
        assertions: 0,
        calls: ["db.truncate"],
      },
    ]);
  });

  it("AC-1: indexes the methods and function properties of Page Objects, without constructor, accessors, private or computed names", () => {
    // Arrange
    const source = [
      'import type { Locator, Page } from "@playwright/test";',
      'import { expect } from "@playwright/test";',
      "",
      "export class CartPage {",
      "  readonly items: Locator;",
      '  readonly title = "Cart";',
      "",
      "  constructor(private readonly page: Page) {",
      '    this.items = page.getByTestId("cart-item");',
      "  }",
      "",
      "  get count() {",
      "    return this.items.count();",
      "  }",
      "",
      "  set filter(value: string) {",
      "    track(value);",
      "  }",
      "",
      "  async open() {",
      '    await this.page.goto("/cart");',
      '    report.step("open");',
      "  }",
      "",
      "  verifyEmpty = async () => {",
      "    await expect(this.items).toHaveCount(0);",
      '    await expect(this.page).toHaveURL("/cart");',
      "  };",
      "",
      "  #reset() {",
      '    track("reset");',
      "  }",
      "",
      '  ["dyn" + "amic"]() {',
      '    track("dynamic");',
      "  }",
      "}",
      "",
      "class CheckoutPage {",
      "  static create = function () {",
      "    return build();",
      "  };",
      "}",
    ].join("\n");

    // Act
    const index = indexOf(source);

    // Assert
    expect(index.helpers).toEqual([
      {
        name: "open",
        className: "CartPage",
        exported: true,
        range: { start: { line: 20, column: 3 }, end: { line: 23, column: 4 } },
        assertions: 0,
        calls: ["report.step"],
      },
      {
        name: "verifyEmpty",
        className: "CartPage",
        exported: true,
        range: { start: { line: 25, column: 3 }, end: { line: 28, column: 5 } },
        assertions: 2,
        calls: [],
      },
      {
        name: "create",
        className: "CheckoutPage",
        exported: false,
        range: { start: { line: 40, column: 3 }, end: { line: 42, column: 5 } },
        assertions: 0,
        calls: ["build"],
      },
    ]);
  });

  it("AC-1: indexes the keys of an object literal passed to extend as fixtures", () => {
    // Arrange
    const source = [
      'import { test as base } from "@playwright/test";',
      'import { LoginPage } from "./login-page";',
      "",
      "export const test = base.extend<{ loginPage: LoginPage; user: string }>({",
      "  loginPage: async ({ page }, use) => {",
      "    await use(new LoginPage(page));",
      "  },",
      '  user: ["admin", { option: true }],',
      "});",
      "",
      "export const adminTest = test.extend({ admin: true });",
      "",
      "export const sharedTest = base.extend(sharedFixtures);",
    ].join("\n");

    // Act
    const index = indexOf(source);

    // Assert
    expect(index.fixtures).toEqual([
      { name: "loginPage", location: { line: 5, column: 3 } },
      { name: "user", location: { line: 8, column: 3 } },
      { name: "admin", location: { line: 11, column: 40 } },
    ]);
  });

  it("AC-1: records each import with its aliases, default, namespace and type-only bindings", () => {
    // Arrange
    const source = [
      'import { test as base, expect } from "@playwright/test";',
      'import config from "./config";',
      'import * as fs from "node:fs";',
      'import type { Page } from "@playwright/test";',
      'import { type Locator, devices } from "@playwright/test";',
      'import "./setup";',
    ].join("\n");

    // Act
    const index = indexOf(source);

    // Assert
    expect(index.imports).toEqual([
      {
        source: "@playwright/test",
        typeOnly: false,
        bindings: [
          { imported: "test", local: "base", typeOnly: false },
          { imported: "expect", local: "expect", typeOnly: false },
        ],
      },
      {
        source: "./config",
        typeOnly: false,
        bindings: [{ imported: "default", local: "config", typeOnly: false }],
      },
      {
        source: "node:fs",
        typeOnly: false,
        bindings: [{ imported: "*", local: "fs", typeOnly: false }],
      },
      {
        source: "@playwright/test",
        typeOnly: true,
        bindings: [{ imported: "Page", local: "Page", typeOnly: true }],
      },
      {
        source: "@playwright/test",
        typeOnly: false,
        bindings: [
          { imported: "Locator", local: "Locator", typeOnly: true },
          { imported: "devices", local: "devices", typeOnly: false },
        ],
      },
      { source: "./setup", typeOnly: false, bindings: [] },
    ]);
  });

  it("AC-1: records each exported name: declarations, aliases, re-exports, export * and types", () => {
    // Arrange
    const source = [
      "export const first = 1, second = 2;",
      "export const { region } = settings;",
      "export function login() {}",
      "export class LoginPage {}",
      "const local = 1;",
      "type Options = { debug: boolean };",
      "export { local as renamed, type Options };",
      'export { helper } from "./helpers";',
      'export { original as alias } from "./other";',
      'export * from "./all";',
      'export * as ns from "./ns";',
      "export type User = { name: string };",
      "export interface Account {",
      "  id: string;",
      "}",
      'export type { Role } from "./roles";',
      "export default local;",
    ].join("\n");

    // Act
    const index = indexOf(source);

    // Assert
    expect(index.exports).toEqual([
      { exported: "first", local: "first", source: null, typeOnly: false },
      { exported: "second", local: "second", source: null, typeOnly: false },
      { exported: "login", local: "login", source: null, typeOnly: false },
      { exported: "LoginPage", local: "LoginPage", source: null, typeOnly: false },
      { exported: "renamed", local: "local", source: null, typeOnly: false },
      { exported: "Options", local: "Options", source: null, typeOnly: true },
      { exported: "helper", local: "helper", source: "./helpers", typeOnly: false },
      { exported: "alias", local: "original", source: "./other", typeOnly: false },
      { exported: "*", local: null, source: "./all", typeOnly: false },
      { exported: "ns", local: null, source: "./ns", typeOnly: false },
      { exported: "User", local: "User", source: null, typeOnly: true },
      { exported: "Account", local: "Account", source: null, typeOnly: true },
      { exported: "Role", local: "Role", source: "./roles", typeOnly: true },
      { exported: "default", local: "local", source: null, typeOnly: false },
    ]);
  });

  it("AC-1: indexes describes with their titlePath, where an untitled one and a Playwright one titled empty add no level", () => {
    // Arrange
    const source = playwrightSpec(
      "",
      'test.describe("cart", () => {',
      "  test.describe(() => {",
      '    test.describe("", () => {',
      '      test("adds an item", async ({ page }) => {',
      '        await expect(page.getByText("1 item")).toBeVisible();',
      "      });",
      "    });",
      "  });",
      '  test.describe.serial("checkout", () => {});',
      "});",
    );

    // Act
    const index = indexOf(source);

    // Assert
    expect(index.describes).toEqual([
      {
        titlePath: ["cart"],
        range: { start: { line: 3, column: 1 }, end: { line: 12, column: 3 } },
      },
      {
        titlePath: ["cart"],
        range: { start: { line: 4, column: 3 }, end: { line: 10, column: 5 } },
      },
      {
        titlePath: ["cart"],
        range: { start: { line: 5, column: 5 }, end: { line: 9, column: 7 } },
      },
      {
        titlePath: ["cart", "checkout"],
        range: { start: { line: 11, column: 3 }, end: { line: 11, column: 45 } },
      },
    ]);
  });

  it("AC-1: gives a Mocha describe titled empty its own level", () => {
    // Arrange
    const source = ['describe("", () => {', '  it("loads", () => {});', "});"].join("\n");

    // Act
    const index = indexOf(source);

    // Assert
    expect(index.describes).toEqual([
      {
        titlePath: [""],
        range: { start: { line: 1, column: 1 }, end: { line: 3, column: 3 } },
      },
    ]);
  });

  it("AC-1: records the module let and var variables each test assigns and reads, sorted and once each", () => {
    // Arrange
    const source = playwrightSpec(
      "",
      "let orderId: string;",
      "var count = 0;",
      "",
      'test("creates an order", async () => {',
      '  orderId = "A1";',
      "  count = count + 1;",
      "});",
      "",
      'test("reads the order", async ({ page }) => {',
      "  await page.goto(`/orders/${orderId}`);",
      "  expect(count).toBe(1);",
      "  expect(orderId).toBeTruthy();",
      "});",
    );

    // Act
    const index = indexOf(source);

    // Assert
    expect(stateOf(index)).toEqual([
      {
        titlePath: ["creates an order"],
        moduleReads: ["count"],
        moduleWrites: ["count", "orderId"],
        fileReads: [],
        fileWrites: [],
      },
      {
        titlePath: ["reads the order"],
        moduleReads: ["count", "orderId"],
        moduleWrites: [],
        fileReads: [],
        fileWrites: [],
      },
    ]);
  });

  it("AC-1: does not count a local variable that shadows a module variable", () => {
    // Arrange
    const source = playwrightSpec(
      "",
      "let orderId: string;",
      "",
      'test("uses its own order", async () => {',
      '  let orderId = "local";',
      '  orderId = "B2";',
      '  expect(orderId).toBe("B2");',
      "});",
      "",
      'test("assigns the module order", async () => {',
      '  orderId = "A1";',
      "});",
    );

    // Act
    const index = indexOf(source);

    // Assert
    expect(stateOf(index)).toEqual([
      {
        titlePath: ["uses its own order"],
        moduleReads: [],
        moduleWrites: [],
        fileReads: [],
        fileWrites: [],
      },
      {
        titlePath: ["assigns the module order"],
        moduleReads: [],
        moduleWrites: ["orderId"],
        fileReads: [],
        fileWrites: [],
      },
    ]);
  });

  it("AC-1: takes a property assignment as a read of a let and ignores a mutated const", () => {
    // Arrange
    const source = playwrightSpec(
      "",
      "let session = { id: 0 };",
      "const state = { id: 0 };",
      "",
      'test("mutates the state", async () => {',
      "  session.id = 1;",
      "  state.id = 1;",
      "});",
    );

    // Act
    const index = indexOf(source);

    // Assert
    expect(stateOf(index)).toEqual([
      {
        titlePath: ["mutates the state"],
        moduleReads: ["session"],
        moduleWrites: [],
        fileReads: [],
        fileWrites: [],
      },
    ]);
  });

  it.each([
    ['fs.writeFileSync("out/state.json", "{}");'],
    ['await writeFile("out/state.json", "{}");'],
    ['await fs.promises.appendFile("out/state.json", "{}");'],
    ['appendFileSync("out/state.json", "{}");'],
  ])("AC-1: records the literal path written by %s", (call) => {
    // Arrange
    const source = playwrightSpec('test("saves the state", async () => {', `  ${call}`, "});");

    // Act
    const index = indexOf(source);

    // Assert
    expect(stateOf(index)).toEqual([
      {
        titlePath: ["saves the state"],
        moduleReads: [],
        moduleWrites: [],
        fileReads: [],
        fileWrites: ["out/state.json"],
      },
    ]);
  });

  it.each([
    ['await readFile("out/state.json", "utf8");'],
    ['fs.readFileSync("out/state.json", "utf8");'],
  ])("AC-1: records the literal path read by %s", (call) => {
    // Arrange
    const source = playwrightSpec('test("loads the state", async () => {', `  ${call}`, "});");

    // Act
    const index = indexOf(source);

    // Assert
    expect(stateOf(index)).toEqual([
      {
        titlePath: ["loads the state"],
        moduleReads: [],
        moduleWrites: [],
        fileReads: ["out/state.json"],
        fileWrites: [],
      },
    ]);
  });

  it("AC-1: records only literal file paths, sorted and once each", () => {
    // Arrange
    const source = playwrightSpec(
      'import * as fs from "node:fs";',
      "",
      'const statePath = "out/variable.json";',
      "",
      'test("writes the logs", async () => {',
      '  fs.writeFileSync("out/state.json", "{}");',
      '  fs.appendFileSync(`out/log.txt`, "line");',
      '  fs.writeFileSync(statePath, "{}");',
      '  fs.writeFileSync(`out/${name}.json`, "{}");',
      '  fs.writeFileSync("out/state.json", "{}");',
      '  fs.readFileSync(statePath, "utf8");',
      "});",
    );

    // Act
    const index = indexOf(source);

    // Assert
    expect(stateOf(index)).toEqual([
      {
        titlePath: ["writes the logs"],
        moduleReads: [],
        moduleWrites: [],
        fileReads: [],
        fileWrites: ["out/log.txt", "out/state.json"],
      },
    ]);
  });
});
