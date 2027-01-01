import type { Reporter } from "@atium/core";

/**
 * Creates the reporter for `--format json` (13-score-baseline-reports.md
 * §21.5, ADR-0027): the report as JSON that matches the published
 * `report.v1.json` schema, indented with 2 spaces and ending in a newline.
 *
 * The same report always gives the same bytes: the keys of every object,
 * `evidence` included, are sorted by UTF-16 code units. Arrays keep the order
 * `createReport` gave them.
 *
 * @returns The reporter. `render` rejects with an `AtiumError`
 *   (`MODEL_INVALID`) if the report does not match `ReportSchema`.
 *
 * @example
 * ```ts
 * const json = await createJsonReporter().render(report);
 * ```
 */
export function createJsonReporter(): Reporter {
  return {
    id: "json",
    render: () => Promise.reject(new Error("not implemented")),
  };
}
