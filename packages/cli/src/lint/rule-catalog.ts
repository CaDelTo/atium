import {
  FINDING_CATEGORIES,
  FINDING_CONFIDENCES,
  FINDING_SEVERITIES,
  FINDING_SOURCES,
  ruleDocsUrl,
} from "@atium/core";
import type { Finding, RuleDescriptor } from "@atium/core";
import { z } from "zod";
import { LINT } from "../messages.js";

/** Starts the full ESLint name of the rules of Atium. */
export const OWN_RULE_PREFIX = "atium/";

/** A rule of the plugin: what its `meta.docs` declares (`AtiumCatalogDocs`). */
const RuleSchema = z.object({
  meta: z.object({
    docs: z.object({
      // Only codes with a title, so no rule reaches a report without one. The cast
      // recovers the key type that `Object.keys` loses.
      code: z.enum(Object.keys(LINT.titles) as (keyof typeof LINT.titles)[]),
      severity: z.enum(FINDING_SEVERITIES),
      category: z.enum(FINDING_CATEGORIES),
      confidence: z.enum(FINDING_CONFIDENCES),
      source: z.enum(FINDING_SOURCES),
      equivalents: z.record(z.string(), z.string()).default({}),
    }),
  }),
});

/** What the Findings of a rule have in common (03-linter.md §11.8). */
export interface CatalogRule extends Pick<
  Finding,
  "severity" | "category" | "confidence" | "source"
> {
  /** Stable code, such as `E2E001`. */
  readonly code: string;
}

/** The per-file rules, as their Findings and the report need them. */
export interface RuleCatalog {
  /** One descriptor per rule of the plugin. */
  readonly descriptors: readonly RuleDescriptor[];
  /**
   * The rules by full ESLint name: each own rule, such as `atium/no-focused-test`,
   * and its external equivalents, such as `playwright/no-focused-test`.
   */
  readonly byEslintName: ReadonlyMap<string, CatalogRule>;
}

/**
 * Reads the catalogue that each rule of the plugin carries in its `meta.docs`.
 *
 * @param rules - The `rules` of `@atium/eslint-plugin`, by name without prefix.
 * @returns The catalogue.
 * @throws `ZodError` if a rule has no valid catalogue entry (a bug of the plugin).
 */
export function readRuleCatalog(rules: Readonly<Record<string, unknown>>): RuleCatalog {
  const descriptors: RuleDescriptor[] = [];
  const byEslintName = new Map<string, CatalogRule>();
  for (const [name, rule] of Object.entries(rules)) {
    const { equivalents, ...entry } = RuleSchema.parse(rule).meta.docs;
    const { code } = entry;
    descriptors.push({
      id: code,
      name,
      shortDescription: LINT.titles[code],
      docsUrl: ruleDocsUrl(code),
    });
    for (const eslintName of [`${OWN_RULE_PREFIX}${name}`, ...Object.values(equivalents)]) {
      byEslintName.set(eslintName, entry);
    }
  }
  return { descriptors, byEslintName };
}
