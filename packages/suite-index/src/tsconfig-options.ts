import path from "node:path";
import type { Logger } from "@atium/core";
import type { CompilerOptions } from "typescript";
import { readSource } from "./read-source.js";

/** Gives the compiler options of a file, or `undefined` when no `tsconfig.json` covers it. */
export type OptionsOf = (file: string) => CompilerOptions | undefined;

/** Options of {@link loadTsconfigOptions}. */
export interface LoadTsconfigOptionsOptions {
  /** The root of the suite, a real path. */
  readonly root: string;
  /** Paths of the indexed files, relative to the root and sorted. */
  readonly files: readonly string[];
  /** Receives a warning for each `tsconfig.json` with errors, and when TypeScript fails. */
  readonly logger: Logger;
  /** Cancels the work between files. */
  readonly signal?: AbortSignal | undefined;
}

/** typescript-eslint has no error code for a file outside every `tsconfig.json`. */
const NOT_COVERED = "was not found by the project service";

/** The files that share their options: asking for each file takes seconds in a large suite. */
function groupOf(file: string): string {
  return `${path.posix.dirname(file)}\n${path.posix.extname(file)}`;
}

/**
 * Asks the project service of TypeScript for the options of each directory and
 * extension, to follow path aliases (03-linter.md §11.4).
 *
 * @param options - See {@link LoadTsconfigOptionsOptions}.
 * @returns The options of each file.
 * @throws The reason of `signal` when it aborts.
 */
export async function loadTsconfigOptions(options: LoadTsconfigOptionsOptions): Promise<OptionsOf> {
  const { root, files, logger, signal } = options;
  const { default: ts } = await import("typescript");
  const { parseAndGenerateServices } = await import("@typescript-eslint/typescript-estree");
  const checked = new Set<string>();

  /** Warns about the errors of a `tsconfig.json`, which the project service keeps to itself. */
  const check = (configFile: string): void => {
    if (checked.has(configFile)) {
      return;
    }
    checked.add(configFile);
    const host = { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => undefined };
    // The first call gives the syntax errors, which the second leaves out.
    const { error } = ts.readConfigFile(configFile, (file) => ts.sys.readFile(file));
    const parsed = ts.getParsedCommandLineOfConfigFile(configFile, {}, host);
    const problem = error ?? parsed?.errors[0];
    if (problem !== undefined) {
      logger.warn("A tsconfig.json has errors; some path aliases may not be followed", {
        file: path.relative(root, configFile),
        error: ts.flattenDiagnosticMessageText(problem.messageText, "\n"),
      });
    }
  };

  const load = async (file: string): Promise<CompilerOptions | undefined> => {
    const filePath = path.join(root, file);
    const fileExists = (name: string): boolean => ts.sys.fileExists(name);
    if (ts.findConfigFile(path.dirname(filePath), fileExists) === undefined) {
      return undefined;
    }
    try {
      // The process shares the service with ESLint, so it needs the real source.
      const { services } = parseAndGenerateServices(await readSource(filePath), {
        filePath,
        projectService: true,
        // The search for a tsconfig.json stops at this directory.
        tsconfigRootDir: path.parse(root).root,
      });
      const found = services.program?.getCompilerOptions();
      const configFile = found?.["configFilePath"];
      if (typeof configFile === "string") {
        check(configFile);
      }
      return found;
    } catch (error) {
      if (!(error instanceof Error && error.message.includes(NOT_COVERED))) {
        logger.warn("Could not read the tsconfig.json of a file; its aliases are not followed", {
          file,
          error,
        });
      }
      return undefined;
    }
  };

  const byGroup = new Map<string, CompilerOptions | undefined>();
  for (const file of files) {
    const group = groupOf(file);
    if (!byGroup.has(group)) {
      byGroup.set(group, await load(file));
      signal?.throwIfAborted();
    }
  }
  return (file) => byGroup.get(groupOf(file));
}
