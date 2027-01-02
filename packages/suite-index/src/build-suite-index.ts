import { realpath } from "node:fs/promises";
import path from "node:path";
import type { Logger } from "@atium/core";
import { IGNORED_PATHS, INDEXED_EXTENSIONS } from "./defaults.js";
import { indexFiles } from "./index-files.js";
import { createModuleResolver } from "./module-resolver.js";
import { resolveSuite } from "./resolve-suite.js";
import type { SettingsOf, SuiteIndex } from "./suite-index.js";
import { loadTsconfigOptions } from "./tsconfig-options.js";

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
  /** Receives a warning for each file left out because of a problem, and for a broken tsconfig. */
  readonly logger: Logger;
  /** Cancels the build between files. */
  readonly signal?: AbortSignal | undefined;
}

/**
 * Finds the files of a test suite, indexes them and follows their imports and
 * helper calls from one file to another (03-linter.md §11.4).
 *
 * A file that cannot be read or parsed, or is over 1 MiB, is left out with a
 * warning and does not stop the build. Path aliases follow the `tsconfig.json`
 * of each file, if it has one. TypeScript and the parser load on the first call.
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
export async function buildSuiteIndex(options: BuildSuiteIndexOptions): Promise<SuiteIndex> {
  const { include, exclude, settingsOf, logger, signal } = options;
  const root = await realpath(options.root);
  const { glob } = await import("tinyglobby");
  const found = await glob([...include], {
    cwd: root,
    absolute: true,
    dot: true,
    followSymbolicLinks: false,
    ignore: [...exclude, ...IGNORED_PATHS],
    ...(signal === undefined ? {} : { signal }),
  });
  const extensions: ReadonlySet<string> = new Set(INDEXED_EXTENSIONS);
  const files = found.filter((file) => extensions.has(path.extname(file)));
  const indexed = await indexFiles({ root, files, settingsOf, logger, signal });
  const paths = indexed.map((file) => file.path);
  const optionsOf = await loadTsconfigOptions({ root, files: paths, logger, signal });
  const resolveModule = await createModuleResolver(root, paths, optionsOf);
  return { files: resolveSuite(indexed, resolveModule) };
}
