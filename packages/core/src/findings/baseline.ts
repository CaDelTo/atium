import { z } from "zod";
import { AtiumError } from "../errors.js";
import type { ReportFinding } from "../model/report.js";
import { quoteForMessage } from "../quote.js";
import { SchemaVersionProbe } from "../storage/run-file-format.js";
import { describeIssues } from "../zod-issues.js";
import { compareMissingLast, compareStrings } from "./compare.js";
import { FindingFingerprintSchema } from "./finding.js";
import type { Finding, FindingFingerprint } from "./finding.js";

/** Version of the baseline file written today (13-score-baseline-reports.md §21.3). */
export const BASELINE_SCHEMA_VERSION = 1;

const DAMAGED_FILE_HINT =
  "The file is damaged or has an unresolved merge conflict. Restore it from Git.";

/** Text that must say something. */
const NonEmptyTextSchema = z.string().min(1);

const BaselineEntrySchema = z
  .strictObject({
    /** Identity of the finding; the only field findings are matched by. */
    fingerprint: FindingFingerprintSchema,
    /** `Finding.ruleId`, so the Git diff of the file is readable. */
    ruleId: NonEmptyTextSchema,
    /** `Finding.location.file`, for the same reason; omitted if the finding has no location. */
    file: NonEmptyTextSchema.exactOptional(),
  })
  .readonly();
/** A frozen finding. It has no line, message or date, so it only changes if the finding does. */
export type BaselineEntry = z.infer<typeof BaselineEntrySchema>;

/**
 * Content of `.atium/baseline.json` (13-score-baseline-reports.md §21.3): the
 * findings a project accepted, so only new ones count. The file is versioned
 * in the user's repository.
 *
 * The schema does not check the order of the entries nor that fingerprints are
 * unique: a Git merge can break both, and {@link updateBaseline} restores them.
 */
export const BaselineSchema = z
  .strictObject({
    /** Version of this schema. */
    schemaVersion: z.literal(BASELINE_SCHEMA_VERSION),
    /** The frozen findings. */
    findings: z.array(BaselineEntrySchema).readonly(),
  })
  .readonly();
/** Content of `.atium/baseline.json`. See {@link BaselineSchema}. */
export type Baseline = z.infer<typeof BaselineSchema>;

/**
 * {@link BaselineSchema} without checking the entries. The file is untrusted
 * and Zod collects the issues of every item: millions of damaged entries would
 * exhaust the memory, so `parseBaseline` checks them one by one.
 */
const BaselineFileSchema = BaselineSchema.unwrap().extend({ findings: z.array(z.unknown()) });

/** A baseline without findings: the starting point of a project that has no file yet. */
export const EMPTY_BASELINE: Baseline = Object.freeze({
  schemaVersion: BASELINE_SCHEMA_VERSION,
  findings: Object.freeze([]),
});

/** Result of {@link compareWithBaseline}. The names are SARIF's `baselineState` values. */
export interface BaselineComparison {
  /** Findings whose fingerprint is not in the baseline, in input order. */
  readonly new: readonly ReportFinding[];
  /** Findings whose fingerprint is in the baseline, in input order. */
  readonly unchanged: readonly ReportFinding[];
  /** Baseline entries without a finding, in baseline order. */
  readonly absent: readonly BaselineEntry[];
}

/**
 * Classifies findings against a baseline (13-score-baseline-reports.md §21.3).
 * They match by fingerprint only, so a finding that moved to another line is
 * still `unchanged`.
 *
 * @param findings - Findings of an analysis, in any order.
 * @param baseline - The baseline; {@link EMPTY_BASELINE} if the project has none.
 * @returns The findings, with the `baselineState` that `createReport` expects,
 * and the entries that no longer have a finding. It never throws.
 */
export function compareWithBaseline(
  findings: readonly Finding[],
  baseline: Baseline,
): BaselineComparison {
  const known = fingerprintsOf(baseline.findings);
  const current = fingerprintsOf(findings);
  return {
    new: findings
      .filter((finding) => !known.has(finding.fingerprint))
      .map((finding) => ({ ...finding, baselineState: "new" })),
    unchanged: findings
      .filter((finding) => known.has(finding.fingerprint))
      .map((finding) => ({ ...finding, baselineState: "unchanged" })),
    absent: baseline.findings.filter((entry) => !current.has(entry.fingerprint)),
  };
}

/**
 * Freezes the current findings: keeps the entries that still have a finding,
 * adds one per new finding and removes the absent ones
 * (13-score-baseline-reports.md §21.3).
 *
 * Pass every finding of a **complete** analysis. The findings of skipped
 * analyzers, unparsed files or paths left out would be removed as if they were
 * fixed, and would come back as new.
 *
 * @param baseline - The current baseline; {@link EMPTY_BASELINE} to create one.
 * @param findings - Every finding of a complete analysis, in any order.
 * @returns A baseline with one entry per fingerprint, ordered by `file`
 * (missing last), `ruleId` and `fingerprint`; of the entries that share a
 * fingerprint, the first in that order stays. It never throws.
 */
export function updateBaseline(baseline: Baseline, findings: readonly Finding[]): Baseline {
  const known = fingerprintsOf(baseline.findings);
  const current = fingerprintsOf(findings);
  const entries = [
    ...baseline.findings.filter((entry) => current.has(entry.fingerprint)),
    ...findings.filter((finding) => !known.has(finding.fingerprint)).map(toEntry),
  ];
  const byFingerprint = new Map<FindingFingerprint, BaselineEntry>();
  for (const entry of entries.toSorted(compareEntries)) {
    if (!byFingerprint.has(entry.fingerprint)) {
      byFingerprint.set(entry.fingerprint, entry);
    }
  }
  return { schemaVersion: BASELINE_SCHEMA_VERSION, findings: [...byFingerprint.values()] };
}

/**
 * Serializes a baseline as the text of `.atium/baseline.json`: JSON with a
 * 2-space indent, a fixed order of keys and entries, and a final newline.
 * The same entries always give the same bytes.
 *
 * @param baseline - The baseline, usually from {@link updateBaseline}.
 * @returns The text to write.
 */
export function serializeBaseline(baseline: Baseline): string {
  // Rebuilt field by field, so the keys always come in this order.
  const content = {
    schemaVersion: baseline.schemaVersion,
    findings: baseline.findings
      .toSorted(compareEntries)
      .map(({ fingerprint, ruleId, file }) => ({ fingerprint, ruleId, file })),
  };
  return `${JSON.stringify(content, null, 2)}\n`;
}

/**
 * Parses and validates the text of `.atium/baseline.json`. It does not limit
 * the size: the caller checks it before reading the file (16 MiB,
 * 13-score-baseline-reports.md §21.3).
 *
 * @param text - Content of the file, with `\n` or `\r\n` line endings.
 * @param source - The file, as shown to the user in the error.
 * @returns The baseline, with its entries as written.
 * @throws {@link AtiumError} `CONFIG_INVALID`, with a hint, if the text is not
 * valid JSON, has an unsupported `schemaVersion` or does not match
 * {@link BaselineSchema}.
 */
export function parseBaseline(text: string, source: string): Baseline {
  const value = parseJson(text, source);
  const probe = SchemaVersionProbe.safeParse(value);
  if (!probe.success || probe.data.schemaVersion !== BASELINE_SCHEMA_VERSION) {
    const found = probe.success
      ? `schemaVersion ${String(probe.data.schemaVersion)}`
      : "no valid schemaVersion";
    throw new AtiumError(
      "CONFIG_INVALID",
      `Baseline file ${quoteForMessage(source)} has ${found}; this version of Atium reads ${String(BASELINE_SCHEMA_VERSION)}.`,
      { hint: "Update Atium or, if the file is damaged, restore it from Git." },
    );
  }
  const file = BaselineFileSchema.safeParse(value);
  if (!file.success) {
    throw mismatchError(source, file.error.issues);
  }
  for (const [index, entry] of file.data.findings.entries()) {
    const parsed = BaselineEntrySchema.safeParse(entry);
    if (!parsed.success) {
      const at = ["findings", index];
      throw mismatchError(
        source,
        parsed.error.issues.map((issue) => ({ ...issue, path: [...at, ...issue.path] })),
      );
    }
  }
  return BaselineSchema.parse(value);
}

function mismatchError(source: string, issues: readonly z.core.$ZodIssue[]): AtiumError {
  return new AtiumError(
    "CONFIG_INVALID",
    `Baseline file ${quoteForMessage(source)} does not match the baseline schema (${describeIssues(issues)}).`,
    { hint: DAMAGED_FILE_HINT },
  );
}

function parseJson(text: string, source: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    // Only the error name, and not the error as `cause`: the parser's message
    // quotes part of the file, which is not redacted (as in run-file-reader.ts).
    const reason = error instanceof Error ? error.name : typeof error;
    throw new AtiumError(
      "CONFIG_INVALID",
      `Baseline file ${quoteForMessage(source)} is not valid JSON (${reason}).`,
      { hint: DAMAGED_FILE_HINT },
    );
  }
}

function fingerprintsOf(
  items: readonly { readonly fingerprint: FindingFingerprint }[],
): ReadonlySet<FindingFingerprint> {
  return new Set(items.map((item) => item.fingerprint));
}

function toEntry({ fingerprint, ruleId, location }: Finding): BaselineEntry {
  return location === undefined
    ? { fingerprint, ruleId }
    : { fingerprint, ruleId, file: location.file };
}

/** The order of `compareFindings`, without the position. */
function compareEntries(a: BaselineEntry, b: BaselineEntry): number {
  return (
    compareMissingLast(a.file, b.file, compareStrings) ||
    compareStrings(a.ruleId, b.ruleId) ||
    compareStrings(a.fingerprint, b.fingerprint)
  );
}
