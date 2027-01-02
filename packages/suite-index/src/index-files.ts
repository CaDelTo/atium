import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import type { Logger } from "@atium/core";
import { isAtiumError, toPosixRelative } from "@atium/core/pure";
import { isPageObjectFile } from "@atium/eslint-plugin/syntax";
import type { TSESTree } from "@typescript-eslint/types";
import { MAX_INDEXED_FILE_BYTES } from "./defaults.js";
import { extractFileIndex } from "./extract-file-index.js";
import { sortedNames } from "./sorted-names.js";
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

/** The path relative to the root, or `undefined` for a file outside it. */
function pathInside(root: string, realPath: string): string | undefined {
  try {
    return toPosixRelative(root, realPath);
  } catch (error) {
    if (isAtiumError(error)) {
      return undefined;
    }
    throw error;
  }
}

/** The real paths inside the root, relative to it, once each and sorted; it warns about the others. */
async function pathsInside(options: IndexFilesOptions): Promise<readonly string[]> {
  const { root, files, logger, signal } = options;
  const inside: string[] = [];
  const outside: string[] = [];
  // Sorted, so the warnings do not depend on the order of the files either.
  for (const file of sortedNames(files)) {
    signal?.throwIfAborted();
    try {
      const name = pathInside(root, await realpath(file));
      if (name === undefined) {
        outside.push(file);
      } else {
        inside.push(name);
      }
    } catch (error) {
      logger.warn("Could not find a file; it is left out of the suite index", {
        file: pathInside(root, file) ?? file,
        error,
      });
    }
  }
  if (outside.length > 0) {
    logger.warn("Some files are outside the root; they are left out of the suite index", {
      files: outside.length,
      example: outside[0],
    });
  }
  return sortedNames(inside);
}

/** Loads the parser, which loads TypeScript, only when an index is built. */
async function loadParser(): Promise<(source: string, file: string) => TSESTree.Program> {
  const { parse, simpleTraverse } = await import("@typescript-eslint/typescript-estree");
  return (source, file) => {
    // The extension in `filePath` decides whether the file may hold JSX.
    const program = parse(source, { filePath: file, loc: true, range: true });
    // `extractFileIndex` needs the `parent` of every node, which the last argument sets.
    simpleTraverse(program, { enter: () => undefined }, true);
    return program;
  };
}

/**
 * Reads, parses and indexes the given files (03-linter.md §11.4). The result
 * does not depend on the order of `files`.
 *
 * A file that cannot be read or parsed, or is over the size limit, is left out
 * with a warning. A file whose real path is outside the root is never read; one
 * warning counts them all.
 *
 * @param options - See {@link IndexFilesOptions}.
 * @returns The indexed files, sorted by path.
 * @throws The reason of `signal` when it aborts, or what `settingsOf` throws.
 */
export async function indexFiles(options: IndexFilesOptions): Promise<readonly SuiteFile[]> {
  const { root, settingsOf, logger, signal } = options;
  const indexed: SuiteFile[] = [];
  const parseFile = await loadParser();
  // One at a time: parsing is synchronous work that concurrency would not speed up.
  for (const file of await pathsInside(options)) {
    signal?.throwIfAborted();
    const settings = await settingsOf(file);
    if (settings === undefined) {
      continue;
    }
    const realPath = path.join(root, file);
    let source: string;
    let program: TSESTree.Program;
    try {
      const { size } = await stat(realPath);
      if (size > MAX_INDEXED_FILE_BYTES) {
        logger.warn("A file is too large; it is left out of the suite index", {
          file,
          bytes: size,
          limit: MAX_INDEXED_FILE_BYTES,
        });
        continue;
      }
      // ESLint drops the byte order mark too, so columns match on the first line.
      source = (await readFile(realPath, "utf8")).replace(/^\uFEFF/u, "");
      program = parseFile(source, realPath);
    } catch (error) {
      logger.warn("Could not read or parse a file; it is left out of the suite index", {
        file,
        error,
      });
      continue;
    }
    indexed.push({
      path: file,
      index: extractFileIndex(program, source, settings),
      isPageObject: isPageObjectFile(file, root, settings.pageObjectDirs ?? []),
    });
  }
  // An abort while the files were searched leaves a short list, which is not the suite.
  signal?.throwIfAborted();
  return indexed;
}
