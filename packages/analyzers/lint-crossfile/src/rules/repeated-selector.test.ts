import type { IndexedLocator } from "@atium/suite-index";
import { describe, expect, it } from "vitest";
import type { SuiteFileBuilder } from "../../test/suite-builder.js";
import { aSuite, aSuiteFile } from "../../test/suite-builder.js";
import { LintCrossfileConfigSchema } from "../config.js";
import type { RuleHit } from "../crossfile-rule.js";
import { repeatedSelector } from "./repeated-selector.js";

function check(files: readonly SuiteFileBuilder[], config: unknown = {}): readonly RuleHit[] {
  const suite = files.reduce((builder, file) => builder.withFile(file), aSuite());
  return repeatedSelector.check(suite.build(), LintCrossfileConfigSchema.parse(config));
}

/** Where the hits are, sorted: the design does not fix the order of the hits. */
function placesOf(hits: readonly RuleHit[]): readonly string[] {
  return hits
    .map(({ file, location }) => `${file.path}:${String(location.line)}`)
    .toSorted((a, b) => a.localeCompare(b));
}

function messageFor(files: number, minFiles = 3): string {
  return `This selector is repeated in ${String(files)} files outside Page Objects (${String(minFiles)} or more are reported), so a change to the page means editing all of them. Move it to a Page Object or a shared helper.`;
}

/** One file per path, each with one use of the selector. */
function filesWith(
  paths: readonly string[],
  selector: string | null = "#pay",
  overrides: Partial<IndexedLocator> = {},
): readonly SuiteFileBuilder[] {
  return paths.map((path) => aSuiteFile(path).withLocator(selector, overrides));
}

// 03-linter.md §11.4, "E2E007, selector repetido".
describe("E2E007, repeated selector", () => {
  it("AC-1: does not report a selector in 2 files", () => {
    expect(check(filesWith(["a.spec.ts", "b.spec.ts"]))).toEqual([]);
  });

  it("AC-1: reports each use of a selector in 3 files, with its position, code and message", () => {
    const location = { line: 7, column: 9 };
    const code = "page.locator('#pay')";

    const hits = check(
      filesWith(["a.spec.ts", "b.spec.ts", "c.spec.ts"], "#pay", { location, code }),
    );

    expect(placesOf(hits)).toEqual(["a.spec.ts:7", "b.spec.ts:7", "c.spec.ts:7"]);
    expect(hits.map((hit) => ({ ...hit, file: undefined }))).toEqual(
      Array.from({ length: 3 }, () => ({
        file: undefined,
        location,
        code,
        message: messageFor(3),
      })),
    );
  });

  it("AC-1: does not count a Page Object file towards the threshold", () => {
    const pageObject = aSuiteFile("pages/cart.ts").withLocator("#pay").asPageObject();

    expect(check([...filesWith(["a.spec.ts", "b.spec.ts"]), pageObject])).toEqual([]);
  });

  it("AC-1: does not report the uses in a Page Object file nor count it in the message", () => {
    const pageObject = aSuiteFile("pages/cart.ts").withLocator("#pay").asPageObject();

    const hits = check([...filesWith(["a.spec.ts", "b.spec.ts", "c.spec.ts"]), pageObject]);

    expect(placesOf(hits)).toEqual(["a.spec.ts:1", "b.spec.ts:1", "c.spec.ts:1"]);
    expect(hits[0]?.message).toBe(messageFor(3));
  });

  const twice = aSuiteFile("a.spec.ts").withLocator("#pay").withLocator("#pay");

  it("AC-1: counts several uses in a file as one file", () => {
    expect(check([twice, ...filesWith(["b.spec.ts"])])).toEqual([]);
  });

  it("AC-1: reports every use in a file, and the message counts files", () => {
    const hits = check([twice, ...filesWith(["b.spec.ts", "c.spec.ts"])]);

    expect(placesOf(hits)).toEqual(["a.spec.ts:1", "a.spec.ts:2", "b.spec.ts:1", "c.spec.ts:1"]);
    expect(new Set(hits.map((hit) => hit.message))).toEqual(new Set([messageFor(3)]));
  });

  it("AC-1: counts each selector on its own", () => {
    const files = [...filesWith(["a.spec.ts", "b.spec.ts"]), ...filesWith(["c.spec.ts"], "#Pay")];

    expect(check(files)).toEqual([]);
  });

  it.each<[string, string | null, Partial<IndexedLocator>]>([
    ["the argument of a getBy*", "Pay", { method: "getByText" }],
    ["a selector that is not a literal", null, {}],
    ["a Cypress alias", "@user", { method: "get", framework: "cypress" }],
  ])("AC-1: does not count %s", (_name, selector, overrides) => {
    const files = filesWith(["a.spec.ts", "b.spec.ts", "c.spec.ts"], selector, overrides);

    expect(check(files)).toEqual([]);
  });

  it.each<[string, string, Partial<IndexedLocator>]>([
    ["an unknown selector", "text=Pay", {}],
    ["a generic selector", "body", {}],
    ["$()", "#pay", { method: "$" }],
    ["cy.get()", "#pay", { method: "get", framework: "cypress" }],
    ["cy.xpath()", "//button", { method: "xpath", framework: "cypress" }],
  ])("AC-1: counts %s", (_name, selector, overrides) => {
    const files = filesWith(["a.spec.ts", "b.spec.ts", "c.spec.ts"], selector, overrides);

    expect(placesOf(check(files))).toEqual(["a.spec.ts:1", "b.spec.ts:1", "c.spec.ts:1"]);
  });

  it.each([
    [2, ["a.spec.ts", "b.spec.ts"], 2],
    [4, ["a.spec.ts", "b.spec.ts", "c.spec.ts"], 0],
    [4, ["a.spec.ts", "b.spec.ts", "c.spec.ts", "d.spec.ts"], 4],
  ])("AC-1: with minFiles %i, %j gives %i hits", (minFiles, paths, count) => {
    const hits = check(filesWith(paths), { options: { E2E007: { minFiles } } });

    expect(hits.map((hit) => hit.message)).toEqual(
      Array.from({ length: count }, () => messageFor(paths.length, minFiles)),
    );
  });
});
