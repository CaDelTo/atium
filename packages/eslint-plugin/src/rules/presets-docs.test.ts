import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { rules } from "./index.js";

const PAGE = join(import.meta.dirname, "../../../../docs/rules/presets.md");

describe("docs/rules/presets.md", () => {
  it("AC-4: lists exactly the equivalents declared in code", () => {
    const declared = Object.entries(rules).flatMap(([name, { meta }]) =>
      Object.entries(meta.docs?.equivalents ?? {}).map(([framework, external]) => [
        `${meta.docs?.code ?? ""} (\`atium/${name}\`)`,
        framework,
        `\`${external}\``,
      ]),
    );

    // Sets, because the order of the rows does not matter.
    expect(new Set(declared)).toEqual(new Set(documentedEquivalents()));
  });
});

/** Rows of the table in the "Equivalent rules" section, without its header. */
function documentedEquivalents(): string[][] {
  const [, section = ""] = readFileSync(PAGE, "utf8").split("\n## Equivalent rules\n");
  const [table = ""] = section.split("\n## ");
  return table
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .slice(2)
    .map((line) => line.split("|").map((cell) => cell.trim()))
    .map(([, own = "", framework = "", external = ""]) => [own, framework.toLowerCase(), external]);
}
