import * as typescriptParser from "@typescript-eslint/parser";
import type { ESLint, Linter } from "eslint";
import cypress from "eslint-plugin-cypress";
import playwright from "eslint-plugin-playwright";
import type { AtiumCatalogRuleModule } from "./create-rule.js";
import { PRESET_EXTERNAL_RULES, PRESET_FILES } from "./defaults.js";
import type { Framework } from "./syntax/framework.js";

/**
 * The presets: `recommended` has the Atium rules with few false positives and
 * `strict` has all of them; both add the relevant external rules. Each one is a
 * list of flat configs with one block per framework, used as
 * `[...atium.configs.recommended]` or `defineConfig([atium.configs.recommended])`.
 */
export type AtiumPresets = Readonly<Record<"recommended" | "strict", Linter.Config[]>>;

/**
 * Builds the presets (03-linter.md §11.1). Each block turns on the Atium rules
 * at the level of their catalogue severity and the external rules of its
 * framework. Where an external rule is equivalent to an Atium one,
 * `recommended` keeps the external rule and `strict` the Atium one (ADR-0029).
 *
 * @param plugin - The plugin object the user's config registers: ESLint rejects
 *   two different objects under the same name.
 * @param rules - The rules of the plugin, with their catalogue entry.
 * @returns The `recommended` and `strict` presets.
 */
export function createPresets(
  plugin: ESLint.Plugin,
  rules: Readonly<Record<string, AtiumCatalogRuleModule>>,
): AtiumPresets {
  const createPreset = (preset: keyof AtiumPresets): Linter.Config[] => [
    {
      name: `atium/${preset}/playwright`,
      files: [PRESET_FILES.all],
      ignores: [...PRESET_FILES.cypress],
      plugins: { atium: plugin, playwright },
      languageOptions: { parser: typescriptParser },
      rules: presetRules(rules, preset, "playwright"),
    },
    {
      name: `atium/${preset}/cypress`,
      files: [...PRESET_FILES.cypress],
      plugins: { atium: plugin, cypress },
      languageOptions: { parser: typescriptParser },
      rules: presetRules(rules, preset, "cypress"),
    },
  ];
  return Object.freeze({
    recommended: createPreset("recommended"),
    strict: createPreset("strict"),
  });
}

/** The rules a preset turns on in the files of a framework, with their level. */
function presetRules(
  rules: Readonly<Record<string, AtiumCatalogRuleModule>>,
  preset: keyof AtiumPresets,
  framework: Framework,
): Linter.RulesRecord {
  const isRecommended = preset === "recommended";
  const own = Object.entries(rules)
    .filter(([, { meta }]) => !isRecommended || meta.docs?.recommended === true)
    .map(([name, { meta }]) => {
      const equivalent = isRecommended ? meta.docs?.equivalents?.[framework] : undefined;
      const level = meta.docs?.severity === "error" ? "error" : "warn";
      return [equivalent ?? `atium/${name}`, level] as const;
    });
  return { ...PRESET_EXTERNAL_RULES[framework], ...Object.fromEntries(own) };
}
