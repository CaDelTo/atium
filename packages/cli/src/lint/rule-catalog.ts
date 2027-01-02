/* eslint-disable @typescript-eslint/no-unused-vars -- stub: implemented after the specification tests */
import type { Finding, RuleDescriptor } from "@atium/core";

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
export function readRuleCatalog(_rules: Readonly<Record<string, unknown>>): RuleCatalog {
  throw new Error("not implemented");
}
