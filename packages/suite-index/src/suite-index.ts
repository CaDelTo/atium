import type { ExtractFileIndexOptions } from "./extract-file-index.js";
import type { FileIndex } from "./file-index.js";

/** A file of a {@link SuiteIndex}. */
export interface SuiteFile {
  /** POSIX path relative to the root, without symlinks. */
  readonly path: string;
  /** What the cross-file rules need from the file. */
  readonly index: FileIndex;
}

/** The index of a whole test suite (03-linter.md §11.4). */
export interface SuiteIndex {
  /** The indexed files, once each, sorted by path in code-unit order. */
  readonly files: readonly SuiteFile[];
}

/**
 * The `settings.atium` of a file, or `undefined` to leave the file out of the
 * index, as ESLint answers for a file it ignores.
 */
export type FileSettings = ExtractFileIndexOptions | undefined;

/**
 * Gives the settings of a file.
 *
 * @param file - POSIX path relative to the root.
 * @returns The settings, or `undefined` to leave the file out.
 */
export type SettingsOf = (file: string) => FileSettings | Promise<FileSettings>;
