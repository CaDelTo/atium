import type { Logger } from "@atium/core";
import type { SettingsOf, SuiteFile } from "./suite-index.js";

/** Options of {@link indexFiles}. */
export interface IndexFilesOptions {
  /** The root of the suite, already a real path (`fs.realpath`). */
  readonly root: string;
  /** Absolute paths of the files to index, in any order; repeated ones count once. */
  readonly files: readonly string[];
  /** The settings of each file. */
  readonly settingsOf: SettingsOf;
  /** Receives a warning for each file that is left out because of a problem. */
  readonly logger: Logger;
  /** Cancels the work between files. */
  readonly signal?: AbortSignal | undefined;
}

/**
 * Reads, parses and indexes the given files (03-linter.md §11.4). The result
 * does not depend on the order of `files`.
 *
 * A file that cannot be read or parsed is left out with a warning. A file whose
 * real path is outside the root is never read; one warning counts them all.
 *
 * @param options - See {@link IndexFilesOptions}.
 * @returns The indexed files, sorted by path.
 * @throws The reason of `signal` when it aborts, or what `settingsOf` throws.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars, @typescript-eslint/require-await -- stub
export async function indexFiles(options: IndexFilesOptions): Promise<readonly SuiteFile[]> {
  throw new Error("not implemented");
}
