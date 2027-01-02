import { describe, expect, it } from "vitest";
import { parseSource, playwrightSpec } from "../test/source.js";
import { extractFileIndex } from "./extract-file-index.js";
import { titlePathAt } from "./title-path-at.js";

// Line 1 is the import that `playwrightSpec` adds.
const source = playwrightSpec(
  'test.describe("cart", () => {', // 2
  "  test.beforeEach(async ({ page }) => {", // 3
  '    await page.goto("/");', // 4
  "  });", // 5
  '  test.describe("checkout", () => {', // 6
  '    test("pays", async ({ page }) => {', // 7
  '      await page.click("#pay");', // 8
  "    });", // 9
  "  });", // 10
  "});", // 11
  "const total = 1;", // 12
);
const index = extractFileIndex(parseSource(source), source, {
  assertFunctionNames: [],
  i18n: false,
});

// 03-linter.md §11.4 (`describes`) and §11.5.
describe("titlePathAt", () => {
  it.each([
    ["inside a test", { line: 8, column: 13 }, ["cart", "checkout", "pays"]],
    ["at the start of a test", { line: 7, column: 5 }, ["cart", "checkout", "pays"]],
    ["at the last character of a test", { line: 9, column: 6 }, ["cart", "checkout", "pays"]],
    ["right after the end of a test", { line: 9, column: 7 }, ["cart", "checkout"]],
    ["right before a test, on its line", { line: 7, column: 4 }, ["cart", "checkout"]],
    ["in a hook of a describe", { line: 4, column: 11 }, ["cart"]],
    ["right after the end of every describe", { line: 11, column: 3 }, []],
    ["at module level", { line: 12, column: 1 }, []],
  ])("gives the titles of a position %s", (_where, position, expected) => {
    expect(titlePathAt(index, position)).toEqual(expected);
  });

  it("gives the titles of the innermost test when tests are nested", () => {
    const outer = index.tests.map((test) => ({
      ...test,
      titlePath: ["outer"],
      range: { start: { line: 2, column: 1 }, end: { line: 11, column: 3 } },
    }));

    const titlePath = titlePathAt(
      { ...index, tests: [...outer, ...index.tests] },
      { line: 8, column: 13 },
    );

    expect(titlePath).toEqual(["cart", "checkout", "pays"]);
  });
});
