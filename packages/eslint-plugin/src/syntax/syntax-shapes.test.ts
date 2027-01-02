import { describe, expect, it } from "vitest";
import { parseSource } from "../../test/parse.js";
import { actionOf } from "./actions.js";
import { locatorOf } from "./locators.js";
import { classifyBlock } from "./structure.js";
import { fixedWaitOf } from "./waits.js";

function callIn(code: string) {
  return parseSource(code).call(code);
}

const ONLY_TEST = {
  kind: "test",
  name: "test.only",
  runner: "playwright",
  modifiers: ["only"],
  title: { type: "Literal", value: "x" },
};

// Other spellings of the same call (03-linter.md §11.3 and §11.3.1).
describe("computed keys written as a template without expressions", () => {
  it("AC-1: recognizes page[`click`] as the same action as page.click", () => {
    const click = { name: "click", framework: "playwright" };

    expect(actionOf(callIn('page.click("#x")'))).toMatchObject(click);
    expect(actionOf(callIn('page[`click`]("#x")'))).toMatchObject(click);
  });

  it("AC-1: recognizes a cy command named by a template key", () => {
    expect(actionOf(callIn('cy.get("a")[`click`]()'))).toMatchObject({
      name: "click",
      framework: "cypress",
    });
  });

  it("AC-1: recognizes a locator query named by a template key", () => {
    expect(locatorOf(callIn('page[`getByRole`]("button")'))).toMatchObject({
      kind: "query",
      method: "getByRole",
      framework: "playwright",
      selector: { type: "Literal", value: "button" },
    });
  });

  it("AC-1: recognizes a fixed wait named by a template key", () => {
    expect(fixedWaitOf(callIn("page[`waitForTimeout`](500)"))).toMatchObject({
      kind: "waitForTimeout",
      duration: { type: "Literal", value: 500 },
    });
  });

  it("AC-1: recognizes a test modifier named by a template key", () => {
    expect(classifyBlock(callIn('test[`only`]("x", () => {})'))).toMatchObject(ONLY_TEST);
  });

  it("does not recognize a template key with an expression", () => {
    expect(actionOf(callIn('page[`cl${"ick"}`]("#x")'))).toBeUndefined();
    expect(classifyBlock(callIn('test[`${"only"}`]("x", () => {})'))).toBeUndefined();
  });
});

describe("test.only with type arguments", () => {
  it.each(['(test.only<Fixtures>)("x", () => {})', 'test.only<Fixtures>?.("x", () => {})'])(
    "AC-2: classifies %s like test.only",
    (code) => {
      expect(classifyBlock(callIn(code))).toMatchObject(ONLY_TEST);
    },
  );

  it.each(['test.only("x", () => {})', 'test.only<Fixtures>("x", () => {})'])(
    "classifies the direct form %s as a test with the only modifier",
    (code) => {
      expect(classifyBlock(callIn(code))).toMatchObject(ONLY_TEST);
    },
  );
});
