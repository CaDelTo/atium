import type { Reporter } from "@atium/core";

/**
 * Creates the reporter for `--format sarif` (03-linter.md §11.6): the report
 * as SARIF 2.1.0, indented with 2 spaces and ending in a newline.
 *
 * Findings without `location` are left out, because GitHub requires one in
 * every result. A finding without `line` points to the whole file. The output
 * has no suggestions, evidence, owners, test ids or skipped analyzers.
 *
 * @returns The reporter. The same report always gives the same bytes.
 *
 * @example
 * ```ts
 * const sarif = await createSarifReporter().render(report);
 * ```
 */
export function createSarifReporter(): Reporter {
  return {
    id: "sarif",
    render: () => Promise.reject(new Error("not implemented")),
  };
}
