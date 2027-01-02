import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { RULE_SWITCH_DEFAULTS } from "../defaults.js";
import { rules } from "./index.js";

const DOCS_DIR = join(import.meta.dirname, "../../../../../docs");

/** The `##` headings of a page of docs/rules, in order; none when it does not exist. */
function sectionsOf(page: string): readonly string[] {
  const file = join(DOCS_DIR, "rules", page);
  return existsSync(file) ? (readFileSync(file, "utf8").match(/^## .+$/gmu) ?? []) : [];
}

/** The cells of the row of a rule in the catalogue, 03-linter.md §11.8. */
function catalogueRow(code: string): readonly string[] | undefined {
  return readFileSync(join(DOCS_DIR, "design/03-linter.md"), "utf8")
    .split("\n")
    .map((line) => line.split("|").map((cell) => cell.trim()))
    .find((cells) => cells[1] === code && cells[2] === "— (cross-file)")
    ?.slice(3, 8);
}

describe("documentation of the cross-file rules", () => {
  it.each(rules)("AC-4: $code has its page, with the sections of the template", ({ code }) => {
    const template = sectionsOf("_template.md");

    expect(template).toHaveLength(5);
    expect(sectionsOf(`${code.toLowerCase()}.md`)).toEqual(template);
  });

  it.each(rules)("$code matches its row of the catalogue in 03-linter.md §11.8", (rule) => {
    expect(catalogueRow(rule.code)).toEqual([
      rule.severity,
      rule.category,
      rule.confidence,
      rule.source,
      { on: "activa", off: "desactivada" }[RULE_SWITCH_DEFAULTS[rule.code]],
    ]);
  });
});
