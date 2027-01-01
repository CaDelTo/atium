import { z } from "zod";
import type { ReportFinding } from "../model/report.js";
import { FindingFingerprintSchema } from "./finding.js";
import type { Finding } from "./finding.js";

/** Version of the baseline file written today (13-score-baseline-reports.md §21.3). */
export const BASELINE_SCHEMA_VERSION = 1;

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
  return notImplemented(findings, baseline);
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
  return notImplemented(baseline, findings);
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
  return notImplemented(baseline);
}

/**
 * Parses and validates the text of `.atium/baseline.json`.
 *
 * @param text - Content of the file, with `\n` or `\r\n` line endings.
 * @param source - The file, as shown to the user in the error.
 * @returns The baseline, with its entries as written.
 * @throws {@link AtiumError} `CONFIG_INVALID`, with a hint, if the text is not
 * valid JSON, has an unsupported `schemaVersion` or does not match
 * {@link BaselineSchema}.
 */
export function parseBaseline(text: string, source: string): Baseline {
  return notImplemented(text, source);
}

/** Stub of the red phase; the implementation removes it. */
function notImplemented(...args: readonly unknown[]): never {
  throw new Error(`not implemented (${String(args.length)} arguments)`);
}
