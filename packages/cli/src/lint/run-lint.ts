/* eslint-disable @typescript-eslint/no-unused-vars -- stub: implemented after the specification tests */
import type { RunningCommandContext } from "../command-context.js";
import type { ExitCode } from "../exit-codes.js";

/**
 * `atium lint`: analyzes the files with the per-file rules and writes the
 * report to stdout or to `--output` (03-linter.md §11.10).
 *
 * @param context - Working directory, environment, streams and global options.
 * @param paths - Files, directories or globs to analyze instead of `lint.include`.
 * @returns `1` if there is a new Finding of severity `error`, otherwise `0`; the
 * codes of a failure are those of `reportError` (18-cli-config.md §26.2).
 */
export function runLint(
  _context: RunningCommandContext,
  _paths: readonly string[],
): Promise<ExitCode> {
  return Promise.reject(new Error("not implemented"));
}
