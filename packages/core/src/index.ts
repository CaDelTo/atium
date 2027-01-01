/**
 * Shared foundation of Atium: the data model, findings, configuration, CI
 * detection, run files, storage interfaces, redaction, the analysis pipeline
 * and the error, logging and time helpers every other package builds on.
 *
 * Other entry points: `@atium/core/pure` re-exports only the modules without
 * I/O, `@atium/core/terminal` escapes text for a terminal, and
 * `@atium/core/testing` and `@atium/core/test-contracts` hold test helpers.
 * The four are internal to Atium's own packages.
 *
 * @packageDocumentation
 */
export { assertNever } from "./assert-never.js";
export { detectRunContext, LOCAL_PROVIDER } from "./ci/detect-run-context.js";
export type { DetectRunContextOptions, RunContext } from "./ci/detect-run-context.js";
export { createGitClient } from "./ci/git-client.js";
export type { CreateGitClientOptions, GitClient } from "./ci/git-client.js";
export { systemClock } from "./clock.js";
export type { Clock } from "./clock.js";
export { loadConfig } from "./config/load-config.js";
export type { LoadConfigOptions, LoadedConfig } from "./config/load-config.js";
export type { ConfigEnv, ConfigFlags } from "./config/resolve-config.js";
export { AtiumConfigSchema, defineConfig, QUARANTINE_MODES } from "./config/schema.js";
export { ATIUM_DIRECTORY, CONFIG_FILE_NAMES, REDACT_DEFAULTS } from "./defaults.js";
export type { AtiumConfig, AtiumConfigInput, QuarantineMode } from "./config/schema.js";
export type { EnvVars } from "./env.js";
export { errnoCode, isMissingFileError } from "./errno.js";
export { AtiumError, ERROR_CODES, isAtiumError } from "./errors.js";
export type { ErrorCode } from "./errors.js";
export { failOpen } from "./fail-open.js";
export type { FailOpenOptions } from "./fail-open.js";
export {
  BASELINE_SCHEMA_VERSION,
  BaselineSchema,
  compareWithBaseline,
  EMPTY_BASELINE,
  parseBaseline,
  serializeBaseline,
  updateBaseline,
} from "./findings/baseline.js";
export type { Baseline, BaselineComparison, BaselineEntry } from "./findings/baseline.js";
export { compareFindings } from "./findings/compare.js";
export { ruleDocsUrl } from "./findings/docs-url.js";
export {
  FINDING_CATEGORIES,
  FINDING_CONFIDENCES,
  FINDING_SEVERITIES,
  FINDING_SOURCES,
  FindingFingerprintSchema,
  FindingSchema,
} from "./findings/finding.js";
export type {
  Finding,
  FindingCategory,
  FindingConfidence,
  FindingFingerprint,
  FindingSeverity,
  FindingSource,
} from "./findings/finding.js";
export { fingerprintOf } from "./findings/fingerprint-of.js";
export { lintFingerprint, lintFingerprints } from "./findings/lint-fingerprint.js";
export type { LintFindingInput, LintFingerprintParts } from "./findings/lint-fingerprint.js";
export { computeTestId, TITLE_PATH_SEPARATOR } from "./identity.js";
export type { TestIdentity } from "./identity.js";
export { LOG_LEVELS } from "./logger.js";
export type { LogContext, Logger, LogLevel } from "./logger.js";
export { ATTEMPT_STATUSES, AttemptSchema } from "./model/attempt.js";
export type { Attempt, AttemptStatus } from "./model/attempt.js";
export { BddContextSchema } from "./model/bdd.js";
export type { BddContext } from "./model/bdd.js";
export { ErrorOccurrenceSchema } from "./model/error-occurrence.js";
export type { ErrorOccurrence } from "./model/error-occurrence.js";
export { FingerprintSchema, RunIdSchema, TestIdSchema } from "./model/ids.js";
export type { Fingerprint, RunId, TestId } from "./model/ids.js";
export { NetworkCallSchema, NetworkSummarySchema } from "./model/network.js";
export type { NetworkCall, NetworkSummary } from "./model/network.js";
export {
  BASELINE_STATES,
  REPORT_SCHEMA_VERSION,
  ReportFindingSchema,
  ReportSchema,
  RuleDescriptorSchema,
  SkippedAnalyzerEntrySchema,
} from "./model/report.js";
export type {
  BaselineState,
  Report,
  ReportFinding,
  RuleDescriptor,
  SkippedAnalyzerEntry,
} from "./model/report.js";
export { FRAMEWORK_NAMES, RunSchema, SCHEMA_VERSION } from "./model/run.js";
export type { FrameworkName, Run } from "./model/run.js";
export { TestCaseSchema } from "./model/test-case.js";
export type { TestCase } from "./model/test-case.js";
export { TEST_OUTCOMES, TestResultSchema } from "./model/test-result.js";
export type { TestOutcome, TestResult } from "./model/test-result.js";
export { truncateUtf8 } from "./model/text.js";
export { displayPath, resolveInside, toPosixRelative } from "./paths.js";
export { ANALYZER_KINDS, CAPABILITIES, SKIP_REASON_KINDS } from "./pipeline/analyzer.js";
export type {
  AnalysisContext,
  Analyzer,
  AnalyzerKind,
  Capability,
  ResolvedProject,
  SkipReasonKind,
} from "./pipeline/analyzer.js";
export { runAnalyzers } from "./pipeline/run-analyzers.js";
export type {
  AnalysisResult,
  RunAnalyzersContext,
  SkippedAnalyzer,
  SkipReason,
} from "./pipeline/run-analyzers.js";
export { quoteForMessage } from "./quote.js";
export { REDACT_PATTERN_IDS } from "./redact/patterns.js";
export type { RedactPatternId } from "./redact/patterns.js";
export { createRedactor, RedactConfigSchema } from "./redact/redactor.js";
export type { HeaderValue, RedactConfig, Redactor } from "./redact/redactor.js";
export { createReport } from "./report/create-report.js";
export type { CreateReportInput } from "./report/create-report.js";
export type { Reporter } from "./report/reporter.js";
export { err, ok } from "./result.js";
export type { Result } from "./result.js";
export { systemScheduler } from "./scheduler.js";
export type { Scheduler } from "./scheduler.js";
export { createStderrLogger } from "./stderr-logger.js";
export type { LogStream, StderrLoggerOptions } from "./stderr-logger.js";
export { parseListRunsQuery } from "./storage/list-runs-query.js";
export type { ParsedListRunsQuery } from "./storage/list-runs-query.js";
export type { RunHeader } from "./storage/run-file-format.js";
export { readRunFile, readRunFileEntries } from "./storage/run-file-reader.js";
export type { RunFileEntry } from "./storage/run-file-reader.js";
export { runFilePath, writeRunFile } from "./storage/run-file-writer.js";
export type { WriteRunFileOptions } from "./storage/run-file-writer.js";
export type { ListRunsQuery, Storage, StorageReader, StorageWriter } from "./storage/storage.js";
export { describeIssues } from "./zod-issues.js";
