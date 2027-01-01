import type { Logger } from "@atium/core";
import type { SettingsOf, SuiteIndex } from "./suite-index.js";

/** Options of {@link buildSuiteIndex}. */
export interface BuildSuiteIndexOptions {
  /** Directory that holds the suite. Nothing outside it is indexed. */
  readonly root: string;
  /** Paths or globs to index, relative to the root; a directory covers its contents. */
  readonly include: readonly string[];
  /** Paths or globs to leave out, relative to the root. */
  readonly exclude: readonly string[];
  /** The `settings.atium` of each file (03-linter.md §11.10). */
  readonly settingsOf: SettingsOf;
  /** Receives a warning for each file that is left out because of a problem. */
  readonly logger: Logger;
  /** Cancels the build between files. */
  readonly signal?: AbortSignal | undefined;
}

/**
 * Finds the files of a test suite and indexes them (03-linter.md §11.4).
 *
 * A file that cannot be read or parsed is left out with a warning and does not
 * stop the build. TypeScript and the parser load on the first call.
 *
 * @param options - See {@link BuildSuiteIndexOptions}.
 * @returns The index, the same for the same files and settings.
 * @throws If the root does not exist, `signal` aborts or `settingsOf` throws.
 *
 * @example
 * ```ts
 * const suite = await buildSuiteIndex({
 *   root: process.cwd(),
 *   include: ["."],
 *   exclude: [],
 *   settingsOf: () => ({ assertFunctionNames: [], i18n: false }),
 *   logger,
 * });
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars, @typescript-eslint/require-await -- stub
export async function buildSuiteIndex(options: BuildSuiteIndexOptions): Promise<SuiteIndex> {
  throw new Error("not implemented");
}
