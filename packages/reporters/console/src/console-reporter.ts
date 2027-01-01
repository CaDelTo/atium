import { assertNever } from "@atium/core";
import type {
  FindingSeverity,
  Redactor,
  Report,
  Reporter,
  ReportFinding,
  RuleDescriptor,
} from "@atium/core";
import { terminalText } from "@atium/core/terminal";
import pc from "picocolors";
import { LOCATION_COLUMN, RULES_WITHOUT_SNIPPET } from "./defaults.js";
import {
  DOCS_PREFIX,
  NO_FILE,
  skipReasonText,
  SUGGESTION_HEADER,
  summaryText,
} from "./messages.js";

type Colors = ReturnType<typeof pc.createColors>;

const INDENT = "  ";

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
  const colors = pc.createColors(options.isTTY && !options.env["NO_COLOR"]);
  return {
    id: "console",
    // Inside `then`, an error of `readSnippet` rejects instead of throwing.
    render: (report) =>
      Promise.resolve(report).then((received) => renderReport(received, options, colors)),
  };
}

function renderReport(report: Report, options: ConsoleReporterOptions, colors: Colors): string {
  const skipped = report.skippedAnalyzers.map(
    (entry) => `Skipped ${singleLine(entry.analyzer)}: ${skipReasonText(entry)}`,
  );
  const blocks = [
    ...findingBlocks(report, options, colors),
    summaryText(report.summary),
    skipped.join("\n"),
  ];
  return `${blocks.filter((block) => block !== "").join("\n\n")}\n`;
}

/** The blocks of every new finding, in the order of the report, with a header per file. */
function findingBlocks(report: Report, options: ConsoleReporterOptions, colors: Colors): string[] {
  const rules = new Map(report.rules.map((rule) => [rule.id, rule]));
  const shown = report.findings.filter(({ baselineState }) => baselineState === "new");
  return shown.flatMap((finding, index) => {
    const rule = rules.get(finding.ruleId);
    const file = finding.location?.file;
    const docsUrl = finding.docsUrl ?? rule?.docsUrl;
    // Findings without location go last, so `undefined` only repeats among them.
    const isNewFile = index === 0 || shown[index - 1]?.location?.file !== file;
    return [
      isNewFile ? colors.bold(singleLine(file ?? NO_FILE)) : "",
      titleLine(finding, rule, colors),
      snippetBlock(finding, options),
      multiLine(finding.message),
      suggestionBlock(finding),
      docsUrl === undefined ? "" : `${DOCS_PREFIX}${singleLine(docsUrl)}`,
    ];
  });
}

function titleLine(
  { ruleId, severity, location }: ReportFinding,
  rule: RuleDescriptor | undefined,
  colors: Colors,
): string {
  const head = `${singleLine(ruleId)} ${severity}`;
  const title = rule === undefined ? "" : ` ${singleLine(rule.shortDescription)}`;
  const start = `${colorBySeverity(colors, severity)(head)}${title}`;
  if (location === undefined) {
    return start;
  }
  const line = location.line === undefined ? "" : `:${String(location.line)}`;
  const place = `${singleLine(location.file)}${line}`;
  const gap = " ".repeat(Math.max(2, LOCATION_COLUMN - head.length - title.length));
  return `${start}${gap}${colors.dim(place)}`;
}

function snippetBlock(
  finding: ReportFinding,
  { redactor, readSnippet }: ConsoleReporterOptions,
): string {
  if (readSnippet === undefined || RULES_WITHOUT_SNIPPET.includes(finding.ruleId)) {
    return "";
  }
  // Redacted before it is cut: half a secret may no longer match.
  const [firstLine = ""] = redactor.redact(readSnippet(finding) ?? "").split(/\r?\n/);
  return indent(terminalText(firstLine.trim()));
}

function suggestionBlock({ suggestion }: ReportFinding): string {
  if (suggestion === undefined) {
    return "";
  }
  const texts = [suggestion.description, suggestion.diff ?? ""].map(multiLine);
  const lines = texts.filter((text) => text !== "").map(indent);
  return lines.length === 0 ? "" : [SUGGESTION_HEADER, ...lines].join("\n");
}

/** Escapes a text that keeps its lines, without the trailing line breaks. */
function multiLine(text: string): string {
  const lines = terminalText(text.replaceAll("\r\n", "\n")).split("\n");
  return lines.slice(0, lines.findLastIndex((line) => line !== "") + 1).join("\n");
}

/** Escapes a text that must stay on one line, so it cannot forge another entry. */
function singleLine(text: string): string {
  return terminalText(text.replaceAll("\r\n", "\n")).replaceAll("\n", "\\u000a");
}

function indent(text: string): string {
  return text.replaceAll(/^(?=.)/gm, INDENT);
}

function colorBySeverity(colors: Colors, severity: FindingSeverity): (text: string) => string {
  switch (severity) {
    case "error":
      return colors.red;
    case "warning":
      return colors.yellow;
    case "info":
      return colors.cyan;
    default:
      return assertNever(severity);
  }
}
