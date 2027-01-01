import path from "node:path";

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

/**
 * Resolves relative imports as TypeScript does for a bundler (03-linter.md
 * §11.4). It knows only the indexed files and never reads the disk. TypeScript
 * loads here and not on import.
 *
 * @param root - The root of the suite, an absolute path.
 * @param files - Paths of the indexed files, relative to the root.
 * @returns The resolver.
 */
export async function createModuleResolver(
  root: string,
  files: readonly string[],
): Promise<ResolveModule> {
  const { default: ts } = await import("typescript");
  const posixRoot = root.replaceAll(path.sep, "/");
  const absolute = (file: string): string => path.posix.join(posixRoot, file);
  const indexed = new Map(files.map((file) => [absolute(file), file]));
  const host = { fileExists: (file: string) => indexed.has(file), readFile: () => undefined };
  const options = { moduleResolution: ts.ModuleResolutionKind.Bundler };
  return (from, specifier) => {
    if (!RELATIVE_SPECIFIER.test(specifier)) {
      return undefined;
    }
    const { resolvedModule } = ts.resolveModuleName(specifier, absolute(from), options, host);
    return resolvedModule && indexed.get(resolvedModule.resolvedFileName);
  };
}
