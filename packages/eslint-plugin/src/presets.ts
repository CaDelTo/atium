import type { ESLint, Linter } from "eslint";
import type { AtiumCatalogRuleModule } from "./create-rule.js";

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
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- stub
  _plugin: ESLint.Plugin,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- stub
  _rules: Readonly<Record<string, AtiumCatalogRuleModule>>,
): AtiumPresets {
  return { recommended: [], strict: [] };
}
