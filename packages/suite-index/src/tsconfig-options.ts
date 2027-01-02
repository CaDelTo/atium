import { statSync } from "node:fs";
import path from "node:path";
import type { Logger } from "@atium/core";
import type typescript from "typescript";
import type { CompilerOptions, Diagnostic } from "typescript";
import { MAX_INDEXED_FILE_BYTES } from "./defaults.js";

/** Gives the compiler options of a file, or `undefined` when no `tsconfig.json` covers it. */
export type OptionsOf = (file: string) => CompilerOptions | undefined;

/** Options of {@link loadTsconfigOptions}. */
export interface LoadTsconfigOptionsOptions {
  /** The root of the suite, a real path. */
  readonly root: string;
  /** Paths of the indexed files, relative to the root. */
  readonly files: readonly string[];
  /** Receives one warning for each `tsconfig.json` with errors. */
  readonly logger: Logger;
  /** Cancels the work between files. */
  readonly signal?: AbortSignal | undefined;
}

type TypeScript = typeof typescript;

/** What a `tsconfig.json` says. */
interface Tsconfig {
  readonly path: string;
  readonly options: CompilerOptions;
  /** The files it covers, by {@link keyOf}. */
  readonly files: ReadonlySet<string>;
  /** Paths of the configurations it references, in the written order. */
  readonly references: readonly string[];
  /** Its first error. */
  readonly problem: string | undefined;
}

function toPosix(file: string): string {
  return file.replaceAll(path.sep, "/");
}

/** Puts a path as TypeScript compares it: `/`, and no case where the file system has none. */
function keyOf(ts: TypeScript, file: string): string {
  const posix = toPosix(file);
  return ts.sys.useCaseSensitiveFileNames ? posix : posix.toLowerCase();
}

/** Whether a pattern of `paths` is a list of texts. With another value, resolving a module throws. */
function isPathsPattern([, targets]: readonly [string, unknown]): boolean {
  return Array.isArray(targets) && targets.every((target) => typeof target === "string");
}

/** Reads a `tsconfig.json`. It throws when nothing can be understood. */
function readTsconfig(ts: TypeScript, configFile: string): Tsconfig {
  const textOf = ({ messageText }: Diagnostic): string =>
    ts.flattenDiagnosticMessageText(messageText, "\n");
  // TypeScript reads what `extends` names as it is: `/dev/zero` would never end.
  const readFile = (file: string): string | undefined => {
    const stats = statSync(file, { throwIfNoEntry: false });
    const isReadable = stats?.isFile() && stats.size <= MAX_INDEXED_FILE_BYTES;
    return isReadable ? ts.sys.readFile(file) : undefined;
  };
  // `errors` below leaves out the syntax errors of the file itself.
  const { error } = ts.readConfigFile(configFile, readFile);
  const host = {
    ...ts.sys,
    readFile,
    onUnRecoverableConfigFileDiagnostic: (diagnostic: Diagnostic) => {
      throw new Error(textOf(diagnostic));
    },
  };
  const parsed = ts.getParsedCommandLineOfConfigFile(configFile, {}, host);
  if (parsed === undefined) {
    throw new Error("TypeScript gives no options for it.");
  }
  const patterns = Object.entries(parsed.options.paths ?? {});
  const valid = patterns.filter(isPathsPattern);
  const problem = error ?? parsed.errors[0];
  return {
    path: configFile,
    options: {
      ...parsed.options,
      ...(patterns.length > 0 && { paths: Object.fromEntries(valid) }),
    },
    files: new Set(parsed.fileNames.map((file) => keyOf(ts, file))),
    references: (parsed.projectReferences ?? []).map((one) => ts.resolveProjectReferencePath(one)),
    problem:
      problem === undefined && valid.length < patterns.length
        ? "A pattern of 'paths' is not a list of texts."
        : problem && textOf(problem),
  };
}

/**
 * Reads the `tsconfig.json` of each file, to follow its path aliases
 * (03-linter.md §11.4). It reads configuration files only, also outside the
 * root, and no source code (ADR-0030).
 *
 * @param options - See {@link LoadTsconfigOptionsOptions}.
 * @returns The options of each file.
 * @throws The reason of `signal` when it aborts.
 */
export async function loadTsconfigOptions(options: LoadTsconfigOptionsOptions): Promise<OptionsOf> {
  const { root, files, logger, signal } = options;
  const { default: ts } = await import("typescript");
  const read = new Map<string, Tsconfig | undefined>();
  const warned = new Set<string>();

  const warn = (configFile: string, error: unknown): void => {
    if (error !== undefined && !warned.has(configFile)) {
      warned.add(configFile);
      const file = toPosix(path.relative(root, configFile));
      const message = "A tsconfig.json has errors; some path aliases may not be followed";
      logger.warn(message, { file, error });
    }
  };

  const load = (configFile: string): Tsconfig | undefined => {
    if (!read.has(configFile)) {
      try {
        read.set(configFile, readTsconfig(ts, configFile));
      } catch (error) {
        read.set(configFile, undefined);
        warn(configFile, error);
      }
    }
    return read.get(configFile);
  };

  /** The configuration that covers a file: this one or, in order and depth first, one it references. */
  const covering = (config: string, file: string, visited: Set<string>): Tsconfig | undefined => {
    if (visited.has(config) || !ts.sys.fileExists(config)) {
      return undefined;
    }
    visited.add(config);
    const tsconfig = load(config);
    if (tsconfig?.files.has(file)) {
      return tsconfig;
    }
    for (const reference of tsconfig?.references ?? []) {
      const found = covering(reference, file, visited);
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  };

  const byFile = new Map<string, CompilerOptions>();
  for (const file of files) {
    const realPath = path.join(root, file);
    const nearest = ts.findConfigFile(path.dirname(realPath), (name) => ts.sys.fileExists(name));
    const tsconfig = nearest && covering(nearest, keyOf(ts, realPath), new Set());
    if (tsconfig) {
      warn(tsconfig.path, tsconfig.problem);
      byFile.set(file, tsconfig.options);
    }
    signal?.throwIfAborted();
  }
  return (file) => byFile.get(file);
}
