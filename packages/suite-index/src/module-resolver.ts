import path from "node:path";
import type { OptionsOf } from "./tsconfig-options.js";

/**
 * Gives the indexed file an import goes to.
 *
 * @param from - Path of the importing file, as in `SuiteFile`.
 * @param specifier - The module specifier, as written.
 * @returns The path of the file, or `undefined` when it is not in the index.
 */
export type ResolveModule = (from: string, specifier: string) => string | undefined;

/** `./login`, `../pages/login`, `.` and `..`. */
const RELATIVE_SPECIFIER = /^\.{1,2}(?:\/|$)/u;

/** `login.d.ts`, `login.d.mts` and `login.d.cts`, which hold no code. */
const DECLARATION_FILE = /\.d\.[cm]?ts$/u;

/**
 * Resolves relative imports and path aliases as TypeScript does for a bundler
 * (03-linter.md §11.4). It knows only the indexed files and never reads the disk. TypeScript
 * loads here and not on import.
 *
 * @param root - The root of the suite, an absolute path.
 * @param files - Paths of the indexed files, relative to the root.
 * @param optionsOf - The compiler options of each file. Without them, only
 *   relative imports resolve.
 * @returns The resolver.
 */
export async function createModuleResolver(
  root: string,
  files: readonly string[],
  optionsOf: OptionsOf = () => undefined,
): Promise<ResolveModule> {
  const { default: ts } = await import("typescript");
  // Not `path.posix.join`, which would drop a slash of `//server/share`.
  const posixRoot = root.replaceAll(path.sep, "/").replace(/\/$/u, "");
  const absolute = (file: string): string => `${posixRoot}/${file}`;
  // TypeScript prefers the types of `login.d.ts` to the code of `login.js`.
  const code = files.filter((file) => !DECLARATION_FILE.test(file));
  const indexed = new Map(code.map((file) => [absolute(file), file]));
  const host = { fileExists: (file: string) => indexed.has(file), readFile: () => undefined };
  return (from, specifier) => {
    const fromTsconfig = optionsOf(from);
    if (fromTsconfig === undefined && !RELATIVE_SPECIFIER.test(specifier)) {
      return undefined;
    }
    // `traceResolution` would need a console in the host.
    const options = {
      ...fromTsconfig,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      traceResolution: false,
    };
    const { resolvedModule } = ts.resolveModuleName(specifier, absolute(from), options, host);
    return resolvedModule && indexed.get(resolvedModule.resolvedFileName);
  };
}
