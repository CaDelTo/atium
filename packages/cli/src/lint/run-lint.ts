import { mkdir, writeFile } from "node:fs/promises";
import * as path from "node:path";
import { assertNever, createRedactor, createReport, quoteForMessage } from "@atium/core";
import type { AtiumConfig, Logger, Redactor, Reporter } from "@atium/core";
import atium from "@atium/eslint-plugin";
import packageJson from "../../package.json" with { type: "json" };
import { createCliLogger } from "../command-context.js";
import type { RunningCommandContext } from "../command-context.js";
import { LINT_FORMATS } from "../defaults.js";
import { EXIT_CODES } from "../exit-codes.js";
import type { ExitCode } from "../exit-codes.js";
import { loadCommandConfig } from "../load-command-config.js";
import { LINT } from "../messages.js";
import { reportError } from "../report-error.js";
import { UsageError } from "../usage-error.js";
import { runEslint } from "./eslint-runner.js";
import type { EslintRun } from "./eslint-runner.js";
import { toFindings } from "./findings.js";
import type { LintFindings } from "./findings.js";
import { readRuleCatalog } from "./rule-catalog.js";
import { createSnippetReader } from "./snippets.js";

/** One of {@link LINT_FORMATS}. */
type LintFormat = (typeof LINT_FORMATS)[number];

/** What `atium lint` was asked to do, once the options and the config are read. */
interface LintTask {
  readonly paths: readonly string[];
  readonly exclude: AtiumConfig["lint"]["exclude"];
  readonly format: LintFormat;
  readonly redactor: Redactor;
  readonly logger: Logger;
}

/**
 * `atium lint`: analyzes the files with the per-file rules and writes the
 * report to stdout or to `--output` (03-linter.md §11.10).
 *
 * @param context - Working directory, environment, streams and global options.
 * @param paths - Files, directories or globs to analyze instead of `lint.include`.
 * @returns `1` if there is a new Finding of severity `error`, otherwise `0`; the
 * codes of a failure are those of `reportError` (18-cli-config.md §26.2).
 * @throws {@link UsageError} for an unsupported `--format` or an empty `--output`,
 * before analyzing anything, and the errors of `loadCommandConfig`.
 */
export async function runLint(
  context: RunningCommandContext,
  paths: readonly string[],
): Promise<ExitCode> {
  const format = lintFormat(context.globals.format);
  if (context.globals.output === "") {
    throw new UsageError(LINT.emptyOutput, LINT.emptyOutputHint);
  }
  const { config, logLevel } = await loadCommandConfig(context);
  const redactor = createRedactor(config.redact);
  try {
    return await lintProject(context, {
      paths: paths.length === 0 ? config.lint.include : paths,
      exclude: config.lint.exclude,
      format,
      redactor,
      logger: createCliLogger(context, { logLevel }, redactor),
    });
  } catch (error) {
    // Here and not in `run`, which does not know the redaction of the config.
    const globals = { ...context.globals, logLevel };
    return reportError(error, { io: context, name: "atium lint", globals, redactor });
  }
}

async function lintProject(context: RunningCommandContext, task: LintTask): Promise<ExitCode> {
  const { cwd } = context;
  const catalog = readRuleCatalog(atium.rules);
  checkPaths(cwd, task.paths);
  const run = await runEslint({ cwd, paths: task.paths, exclude: task.exclude, catalog });
  warnAbout(run, task.logger);
  const result = toFindings(run.files, catalog, task.redactor);
  const report = createReport({
    toolVersion: packageJson.version,
    findings: result.findings,
    rules: catalog.descriptors,
    skipped: [],
  });
  const reporter = await loadReporter(context, task, result);
  await writeOutput(context, await reporter.render(report));
  const failed = report.summary.bySeverity.error.new > 0;
  return failed ? EXIT_CODES.gateFailed : EXIT_CODES.ok;
}

function lintFormat(format: string | undefined): LintFormat {
  if (format === undefined) {
    return LINT_FORMATS[0];
  }
  const known = LINT_FORMATS.find((value) => value === format);
  if (known === undefined) {
    throw new UsageError(LINT.unsupportedFormat(quoteForMessage(format)), LINT.formatHint);
  }
  return known;
}

/** Rejects the paths that ESLint would reject as a bug of the caller, or analyze outside `cwd`. */
function checkPaths(cwd: string, paths: readonly string[]): void {
  for (const given of paths) {
    if (given === "") {
      throw new UsageError(LINT.noFiles(LINT.emptyPath), LINT.noFilesHint);
    }
    const relative = path.relative(cwd, path.resolve(cwd, given));
    if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      throw new UsageError(LINT.outside(quoteForMessage(given)), LINT.outsideHint);
    }
  }
}

function warnAbout(run: EslintRun, logger: Logger): void {
  const { files, outside, hasProjectConfig, hasOwnRules } = run;
  if (!hasProjectConfig) {
    logger.warn(LINT.noEslintConfig);
  } else if (!hasOwnRules) {
    logger.warn(LINT.noAtiumRules);
  }
  if (outside[0] !== undefined) {
    logger.warn(LINT.outsideFiles(outside.length, quoteForMessage(outside[0])));
  }
  for (const { file, messages } of files) {
    for (const { fatal, line, message } of messages) {
      // ESLint's types only declare `true`, but its notice about an ignored file
      // given by name, and no other message, has `false`.
      const kind = fatal as boolean | undefined;
      if (kind === true) {
        // Some parsers quote the token, which can be a secret that no rule reported.
        const reason = message.replace(/(?<=Unexpected token).*/su, "");
        logger.warn(LINT.notParsed(quoteForMessage(file), line, reason));
      } else if (kind === false) {
        logger.warn(LINT.ignoredFile(quoteForMessage(file)));
      }
    }
  }
}

/** Loads only the reporter of the format (05-performance.md, "Arranque del CLI"). */
async function loadReporter(
  { env, stdout, globals }: RunningCommandContext,
  { format, redactor }: LintTask,
  { nodes, secrets }: LintFindings,
): Promise<Reporter> {
  switch (format) {
    case "console": {
      const { createConsoleReporter } = await import("@atium/reporter-console");
      const isTTY = globals.output === undefined && stdout.isTTY === true;
      const readSnippet = createSnippetReader(nodes, secrets);
      return createConsoleReporter({ env, isTTY, redactor, readSnippet });
    }
    case "json":
      return (await import("@atium/reporter-json")).createJsonReporter();
    case "sarif":
      return (await import("@atium/reporter-sarif")).createSarifReporter();
    default:
      return assertNever(format);
  }
}

async function writeOutput(
  { cwd, stdout, globals }: RunningCommandContext,
  rendered: string | Uint8Array,
): Promise<void> {
  if (globals.output === undefined) {
    stdout.write(typeof rendered === "string" ? rendered : new TextDecoder().decode(rendered));
    return;
  }
  const file = path.resolve(cwd, globals.output);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, rendered);
}
