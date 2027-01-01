import type { Redactor, Reporter, ReportFinding } from "@atium/core";

/** Options for {@link createConsoleReporter}. */
export interface ConsoleReporterOptions {
  /** Environment to read `NO_COLOR` from, normally `process.env`. */
  readonly env: Readonly<Record<string, string | undefined>>;
  /** Whether the output goes to a terminal. Colors are used only if it is `true`. */
  readonly isTTY: boolean;
  /** Applied to every snippet, because the output often ends up in CI logs. */
  readonly redactor: Redactor;
  /**
   * Returns the code of the node a finding is about, or `undefined` to show
   * no snippet. Only its first line is shown. It is never called for rules
   * whose node is a secret, such as `E2E012`.
   */
  readonly readSnippet?: (finding: ReportFinding) => string | undefined;
}

/**
 * Creates the reporter for `--format console` (03-linter.md §11.2): the new
 * findings grouped by file, a summary and the skipped analyzers. Findings
 * already in the baseline are only counted.
 *
 * Control characters of every text are escaped. Colors are used only on a
 * terminal and if `NO_COLOR` is unset or empty.
 *
 * @param options - Environment, terminal, redactor and source of the snippets.
 * @returns The reporter. `render` rejects if `readSnippet` throws: the CLI is
 *   the fail-open border, not the reporter.
 *
 * @example
 * ```ts
 * const reporter = createConsoleReporter({
 *   env: process.env,
 *   isTTY: process.stdout.isTTY,
 *   redactor: createRedactor(config.redact),
 * });
 * process.stdout.write(await reporter.render(report));
 * ```
 */
export function createConsoleReporter(options: ConsoleReporterOptions): Reporter {
  return {
    id: "console",
    render: () => Promise.reject(new Error(`not implemented (terminal: ${String(options.isTTY)})`)),
  };
}
