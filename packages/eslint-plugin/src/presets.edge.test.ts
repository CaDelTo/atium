import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ESLint } from "eslint";
import type { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import atium from "./index.js";

const PAGE = readFileSync(join(import.meta.dirname, "../../../docs/rules/presets.md"), "utf8");
const PRESETS = ["recommended", "strict"] as const;
const SPECS = { playwright: "e2e/cart.spec.ts", cypress: "e2e/cart.cy.ts" };
const FRAMEWORKS = ["playwright", "cypress"] as const;
const CASES = PRESETS.flatMap((preset) => FRAMEWORKS.map((of) => ({ preset, framework: of })));

describe("presets against docs/rules/presets.md", () => {
  it.each(CASES)("match what $preset turns on for $framework", async ({ preset, framework }) => {
    const own = tableRows("Atium rules").flatMap(([, name = "", level, recommended, strict]) => {
      const column = preset === "strict" ? strict : recommended;
      const isOn = column === "yes" || (column === "Cypress files only" && framework === "cypress");
      return isOn ? [[name, level]] : [];
    });
    const external = tableRows("External rules")
      .filter(([of = ""]) => of.toLowerCase() === framework)
      .map(([, name = "", level]) => [name, level]);
    const equivalents = tableRows("Equivalent rules")
      .filter(([, of = ""]) => preset === "recommended" && of.toLowerCase() === framework)
      .map(([, , name = ""]) => [name, "error"]);

    const active = await activeRules(atium.configs[preset], SPECS[framework]);

    expect(active).toEqual(Object.fromEntries([...own, ...external, ...equivalents]));
  });

  const documentedOverride: Linter.Config = {
    files: ["e2e/**"],
    rules: { "atium/no-focused-test": "error", "playwright/no-focused-test": "off" },
  };

  it.each([
    { name: "without the override", extra: [], expected: [] },
    { name: "with the override", extra: [documentedOverride], expected: ["atium/no-focused-test"] },
  ])("reports it.only of a Cypress e2e/*.spec.js $name", async ({ extra, expected }) => {
    const eslint = eslintWith([...atium.configs.recommended, ...extra]);
    const code = 'it.only("logs in", () => {});';

    const [result] = await eslint.lintText(code, { filePath: "e2e/login.spec.js" });

    expect(result?.messages.map(({ ruleId }) => ruleId)).toEqual(expected);
  });

  it.each(PRESETS)("lets the user register atium again next to %s", async (preset) => {
    const config = [{ plugins: { atium } }, ...atium.configs[preset], { plugins: { atium } }];

    const active = await activeRules(config, SPECS.cypress);

    expect(active).toHaveProperty(["atium/no-hard-wait"], "warn");
  });

  it.each(["e2e/users.json", "cypress/fixtures/users.json", "cypress/README.md", "a.cy.snap"])(
    "leaves %s, which is not JavaScript or TypeScript, without rules",
    async (file) => {
      expect(await activeRules(atium.configs.strict, file)).toEqual({});
    },
  );
});

/** Cells of the table rows of a section, without header, links or backticks. */
function tableRows(title: string): string[][] {
  const [, rest = ""] = PAGE.split(`\n## ${title}\n`);
  const [section = ""] = rest.split("\n## ");
  const rows = section.split("\n").filter((line) => line.startsWith("|"));
  return rows.slice(2).map((row) => row.split("|").slice(1, -1).map(cellText));
}

function cellText(cell: string): string {
  return /`([^`]+)`/u.exec(cell)?.[1] ?? cell.trim();
}

function eslintWith(overrideConfig: Linter.Config[]): ESLint {
  return new ESLint({ overrideConfigFile: true, overrideConfig });
}

async function activeRules(config: Linter.Config[], file: string): Promise<Record<string, string>> {
  const computed = (await eslintWith(config).calculateConfigForFile(file)) as
    { rules?: Record<string, [number]> } | undefined;
  return Object.fromEntries(
    Object.entries(computed?.rules ?? {})
      .filter(([, [level]]) => level > 0)
      .map(([name, [level]]) => [name, level === 2 ? "error" : "warn"]),
  );
}
