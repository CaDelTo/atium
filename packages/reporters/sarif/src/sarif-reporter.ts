import type { Report, ReportFinding, Reporter, RuleDescriptor } from "@atium/core";
import { FINGERPRINT_KEY, SEVERITY_LEVELS, URI_BASE_ID } from "./defaults.js";

type Location = NonNullable<ReportFinding["location"]>;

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
    render: (report) => Promise.resolve(`${JSON.stringify(sarifLog(report), undefined, 2)}\n`),
  };
}

// The golden file fixes the order of the keys in every object below.
function sarifLog({ toolVersion, rules, findings }: Report) {
  return {
    $schema:
      "https://docs.oasis-open.org/sarif/sarif/v2.1.0/errata01/os/schemas/sarif-schema-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: { driver: { name: "Atium", version: toolVersion, rules: rules.map(sarifRule) } },
        columnKind: "utf16CodeUnits",
        // A finding without location gives no result: GitHub requires one.
        results: findings.flatMap((finding) =>
          finding.location === undefined ? [] : [sarifResult(finding, finding.location)],
        ),
      },
    ],
  };
}

// `JSON.stringify` drops `helpUri` and `region` when they are undefined.
function sarifRule({ id, name, shortDescription, docsUrl }: RuleDescriptor) {
  return { id, name, shortDescription: { text: escapeBraces(shortDescription) }, helpUri: docsUrl };
}

function sarifResult(finding: ReportFinding, { file, line, column }: Location) {
  return {
    ruleId: finding.ruleId,
    level: SEVERITY_LEVELS[finding.severity],
    message: { text: escapeBraces(finding.message) },
    locations: [
      {
        physicalLocation: {
          artifactLocation: { uri: fileUri(file), uriBaseId: URI_BASE_ID },
          // SARIF has no region with a column and no line.
          region: line === undefined ? undefined : { startLine: line, startColumn: column },
        },
      },
    ],
    partialFingerprints: { [FINGERPRINT_KEY]: finding.fingerprint },
    baselineState: finding.baselineState,
  };
}

/** Doubles braces, which SARIF reads as placeholders in message strings (SARIF §3.11.5). */
function escapeBraces(text: string): string {
  return text.replace(/[{}]/g, "$&$&");
}

/** Relative URI of a POSIX path. `encodeURIComponent` throws on lone surrogates, so they go first. */
function fileUri(file: string): string {
  return file
    .replace(/\p{Surrogate}/gu, "\uFFFD")
    .split("/")
    .map(encodeURIComponent)
    .join("/");
}
