import { AST_NODE_TYPES } from "@typescript-eslint/types";
import { describe, expect, it } from "vitest";
import { parseSource } from "../../test/parse.js";
import type { ModuleTarget } from "./helpers.js";
import { helperTargetOf } from "./helpers.js";

/** The target of `call` when every name refers to `definition`, an import or a class. */
function targetOf(definition: string, call: string) {
  const source = parseSource(`${definition} class Scope { #b; run() { ${call}; } }`);
  const isImport = definition.startsWith("import");
  const node = source.node(definition.replace(/^export |^if \(x\) \{ | \}$/g, ""));
  const parent = isImport ? node : null;
  const type = isImport ? "ImportBinding" : "ClassName";
  expect(node.type).not.toBe(AST_NODE_TYPES.Program);
  return helperTargetOf(source.call(call), () => [{ type, node, parent }]);
}

describe("helperTargetOf", () => {
  const pages = 'import * as pages from "./pages";';

  it.each<[string, string, ModuleTarget["kind"], string, ModuleTarget["member"]]>([
    [pages, "pages()", "imported", "pages", null],
    [pages, "pages.login.open()", "imported", "pages", "login.open"],
    [pages, "pages.#b.open()", "imported", "pages", "#b.open"],
    [pages, "pages[name]()", "imported", "pages", undefined],
    [pages, "pages.login().open()", "imported", "pages", undefined],
    [pages, "new pages.Login().open()", "imported", "pages.Login", "open"],
    ["class Menu {}", "Menu.create()", "own-class", "Menu", "create"],
    ["export class Menu {}", "new Menu().open()", "own-class", "Menu", "open"],
  ])("with %s, tells where %s goes", (...[definition, call, kind, target, member]) => {
    expect(targetOf(definition, call)).toStrictEqual({ kind, target, member });
  });

  it("does not follow a class declared in a block", () => {
    expect(targetOf("if (x) { class Menu {} }", "Menu.create()")).toBeUndefined();
  });
});
