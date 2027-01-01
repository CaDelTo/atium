import { AtiumError, describeIssues, ReportSchema } from "@atium/core";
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
    render: (report) => {
      const parsed = ReportSchema.safeParse(report);
      if (!parsed.success) {
        // Not the `ZodError` as `cause`: its message lists every issue, without a limit.
        return Promise.reject(
          new AtiumError(
            "MODEL_INVALID",
            `The report does not match the report schema (${describeIssues(parsed.error.issues)}).`,
            { hint: "Build the report with createReport from @atium/core." },
          ),
        );
      }
      return Promise.resolve(`${JSON.stringify(parsed.data, sortKeys, 2)}\n`);
    },
  };
}

/** `JSON.stringify` replacer that sorts the keys of every object by UTF-16 code units. */
function sortKeys(_key: string, value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return value;
  }
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)));
}
