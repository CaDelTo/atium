import { ESLint } from "eslint";
import type { Linter } from "eslint";
import cypress from "eslint-plugin-cypress";
import playwright from "eslint-plugin-playwright";
import { defineConfig } from "eslint/config";
import { describe, expect, it } from "vitest";
import { PRESET_EXTERNAL_RULES } from "./defaults.js";
import atium from "./index.js";
import { rules } from "./rules/index.js";

type Preset = "recommended" | "strict";

const WARN = 1;
const ERROR = 2;

// The expected sets are literal on purpose: 03-linter.md §11.1 and §11.8 fix them.
const OWN_RECOMMENDED = {
  "atium/no-hard-wait": WARN,
  "atium/no-fragile-css-selector": WARN,
  "atium/no-positional-xpath": WARN,
  "atium/require-assertion": WARN,
  "atium/prefer-web-first-assertion": WARN,
  "atium/no-hardcoded-secret": ERROR,
};
const OWN_ALL = {
  ...OWN_RECOMMENDED,
  "atium/no-positional-locator": WARN,
  "atium/max-test-size": WARN,
  "atium/no-focused-test": ERROR,
};
const PLAYWRIGHT = {
  "playwright/missing-playwright-await": ERROR,
  "playwright/no-networkidle": ERROR,
  "playwright/no-unsafe-references": ERROR,
  "playwright/no-unused-locators": ERROR,
  "playwright/no-wait-for-navigation": ERROR,
  "playwright/valid-expect-in-promise": ERROR,
  "playwright/no-element-handle": WARN,
  "playwright/no-eval": WARN,
  "playwright/no-force-option": WARN,
  "playwright/no-page-pause": WARN,
  "playwright/no-wait-for-selector": WARN,
};
const CYPRESS = {
  "cypress/no-assigning-return-values": ERROR,
  "cypress/no-async-tests": ERROR,
  "cypress/unsafe-to-chain-command": ERROR,
};

const SPECS = { playwright: "e2e/cart.spec.ts", cypress: "e2e/cart.cy.ts" };
// Specs in TypeScript and JavaScript, a Page Object, and the other extensions.
const PLAYWRIGHT_FILES = ["e2e/cart.spec.ts", "e2e/cart.spec.js", "pages/cart-page.ts"].concat(
  ["jsx", "mjs", "cjs", "tsx", "mts", "cts"].map((extension) => `e2e/cart.${extension}`),
);
const CYPRESS_FILES = [
  "e2e/cart.cy.ts",
  "e2e/cart.cy.js",
  "cypress/support/commands.ts",
  "apps/web/cypress/pages/cart.tsx",
];

const ACTIVE_RULES: [Preset, string[], Record<string, number>][] = [
  [
    "recommended",
    PLAYWRIGHT_FILES,
    { ...OWN_RECOMMENDED, ...PLAYWRIGHT, "playwright/no-focused-test": ERROR },
  ],
  [
    "recommended",
    CYPRESS_FILES,
    { ...OWN_RECOMMENDED, ...CYPRESS, "atium/no-focused-test": ERROR },
  ],
  ["strict", PLAYWRIGHT_FILES, { ...OWN_ALL, ...PLAYWRIGHT }],
  ["strict", CYPRESS_FILES, { ...OWN_ALL, ...CYPRESS }],
];

const FOCUSED_PLAYWRIGHT = `import { expect, test } from "@playwright/test";
test.only("shows the total", async ({ page }) => {
  const total: string = "10";
  await page.goto("/cart");
  await expect(page.getByRole("status")).toHaveText(total);
});
`;
const FOCUSED_CYPRESS = `it.only("shows the total", () => {
  const total: string = "10";
  cy.visit("/cart");
  cy.get("[data-testid=total]").should("have.text", total);
});
`;
const PLAYWRIGHT_SPEC = { file: SPECS.playwright, code: FOCUSED_PLAYWRIGHT };
const CYPRESS_SPEC = { file: SPECS.cypress, code: FOCUSED_CYPRESS };
const FOCUSED = [
  { preset: "recommended", ...PLAYWRIGHT_SPEC, ruleId: "playwright/no-focused-test" },
  { preset: "strict", ...PLAYWRIGHT_SPEC, ruleId: "atium/no-focused-test" },
  { preset: "recommended", ...CYPRESS_SPEC, ruleId: "atium/no-focused-test" },
  { preset: "strict", ...CYPRESS_SPEC, ruleId: "atium/no-focused-test" },
] as const;

const EQUIVALENTS = Object.entries(rules).flatMap(([name, rule]) =>
  Object.entries(rule.meta.docs?.equivalents ?? {}).map(([framework, external]) => ({
    file: SPECS[framework as keyof typeof SPECS],
    own: `atium/${name}`,
    external,
  })),
);

describe("presets", () => {
  it.each(
    ACTIVE_RULES.flatMap(([preset, files, expected]) =>
      files.map((file) => ({ preset, file, expected })),
    ),
  )("AC-1: $preset activates exactly its rules in $file", async ({ preset, file, expected }) => {
    expect(await activeRules(preset, file)).toEqual(expected);
  });

  describe.each<[string, (preset: Linter.Config[]) => Linter.Config[]]>([
    ["a spread", (preset) => [...preset]],
    ["defineConfig", (preset) => defineConfig([preset])],
    ["extends", (preset) => defineConfig([{ files: ["e2e/**"], extends: [preset] }])],
  ])("loaded with %s", (_form, load) => {
    it.each(FOCUSED)(
      "AC-1: $preset lints the TypeScript spec $file and reports .only once, with $ruleId",
      async ({ preset, file, ruleId, code }) => {
        const messages = await lint(load(atium.configs[preset]), file, code);

        expect(messages).toMatchObject([{ ruleId, severity: ERROR }]);
      },
    );
  });

  it("AC-2: no own rule and its external equivalent are active together in recommended", async () => {
    const active = await Promise.all(
      EQUIVALENTS.map(async ({ file, own, external }) => {
        const names = Object.keys(await activeRules("recommended", file));
        return names.filter((name) => name === own || name === external);
      }),
    );

    expect(EQUIVALENTS).not.toEqual([]);
    expect(active).toEqual(EQUIVALENTS.map(({ external }) => [external]));
  });

  it.each(Object.values(SPECS))(
    "AC-3: strict activates every rule of the plugin in %s",
    async (file) => {
      const active = Object.keys(await activeRules("strict", file));

      const own = Object.keys(atium.rules).map((name) => `atium/${name}`);
      expect(active).toEqual(expect.arrayContaining(own));
    },
  );

  it("turns on only external rules that exist in their plugin", () => {
    const existing = [
      ...Object.keys(playwright.rules).map((name) => `playwright/${name}`),
      ...Object.keys(cypress.rules).map((name) => `cypress/${name}`),
    ];
    const external = Object.values(PRESET_EXTERNAL_RULES).flatMap((group) => Object.keys(group));

    expect(existing).toEqual(expect.arrayContaining(external));
  });

  it.each([
    { library: "Chai", body: "expect(total).to.equal(3);", expected: [] },
    {
      library: "jest-dom",
      body: 'expect(screen.getByRole("status")).toBeVisible();',
      expected: ["playwright/missing-playwright-await"],
    },
  ])("reports $expected from playwright/* in a $library test", async ({ body, expected }) => {
    const code = `it("shows the total", () => {\n  ${body}\n});\n`;

    const messages = await lint(atium.configs.recommended, "src/cart.test.ts", code);

    const ruleIds = messages.map(({ ruleId }) => ruleId);
    expect(ruleIds.filter((ruleId) => ruleId?.startsWith("playwright/"))).toEqual(expected);
  });
});

function eslintWith(overrideConfig: Linter.Config[]): ESLint {
  return new ESLint({ overrideConfigFile: true, overrideConfig });
}

async function lint(
  config: Linter.Config[],
  filePath: string,
  code: string,
): Promise<Linter.LintMessage[]> {
  const results = await eslintWith(config).lintText(code, { filePath });
  return results.flatMap(({ messages }) => messages);
}

/** The rules that are not off for a file, with their numeric level. */
async function activeRules(preset: Preset, file: string): Promise<Record<string, number>> {
  // ESLint types the computed config as `any`; it normalizes each rule to `[level, ...options]`.
  const config = (await eslintWith(atium.configs[preset]).calculateConfigForFile(file)) as
    { rules?: Record<string, [number, ...unknown[]]> } | undefined;
  const levels = Object.entries(config?.rules ?? {}).map(
    ([name, [level]]) => [name, level] as const,
  );
  return Object.fromEntries(levels.filter(([, level]) => level > 0));
}
