import type { IndexedExport } from "./file-index.js";
import type { ResolveModule } from "./module-resolver.js";
import type { SuiteFile } from "./suite-index.js";

/** What a name stands for: a module, or a declaration of a file by its local name. */
export type Definition =
  | { readonly kind: "module"; readonly file: SuiteFile }
  | { readonly kind: "local"; readonly file: SuiteFile; readonly name: string };

/** Where a name leads. */
export interface Resolution {
  /** `undefined` when it cannot be followed to the end. */
  readonly definition: Definition | undefined;
  /** The exports it goes through, from the importing file to the definition. */
  readonly passed: readonly IndexedExport[];
}

const UNRESOLVED: Resolution = { definition: undefined, passed: [] };

/** Follows names through the imports and re-exports of a suite. */
export class NameResolver {
  readonly #files: ReadonlyMap<string, SuiteFile>;
  readonly #resolveModule: ResolveModule;
  /** Modules and exports already resolved: a barrel is asked for the same ones on every call. */
  readonly #modules = new Map<string, SuiteFile | undefined>();
  readonly #exports = new Map<string, Resolution | undefined>();

  /**
   * @param files - The indexed files by path.
   * @param resolveModule - Finds the file of an import.
   */
  constructor(files: ReadonlyMap<string, SuiteFile>, resolveModule: ResolveModule) {
    this.#files = files;
    this.#resolveModule = resolveModule;
  }

  /**
   * The file a module specifier goes to.
   *
   * @param from - The importing file.
   * @param specifier - The module specifier, as written.
   * @returns The file, or `undefined` when it is not in the index.
   */
  moduleOf(from: SuiteFile, specifier: string): SuiteFile | undefined {
    const key = `${from.path}\n${specifier}`;
    if (!this.#modules.has(key)) {
      const target = this.#resolveModule(from.path, specifier);
      this.#modules.set(key, target === undefined ? undefined : this.#files.get(target));
    }
    return this.#modules.get(key);
  }

  /**
   * Follows a name used in a file, imported or its own.
   *
   * @param file - The file.
   * @param name - The name.
   * @param visited - Exports already asked for: re-exports may form a cycle.
   * @returns Where it leads.
   */
  resolveName(file: SuiteFile, name: string, visited = new Set<string>()): Resolution {
    for (const { source, bindings } of file.index.imports) {
      const binding = bindings.find(({ local }) => local === name);
      if (binding !== undefined) {
        const imported = binding.imported === "*" ? null : binding.imported;
        return this.#follow(this.moduleOf(file, source), imported, visited);
      }
    }
    return { definition: { kind: "local", file, name }, passed: [] };
  }

  /**
   * Follows a name a file exports.
   *
   * @param file - The file.
   * @param name - The exported name.
   * @param visited - Exports already asked for: re-exports may form a cycle.
   * @returns Where it leads, or `undefined` when the file does not export it.
   */
  resolveExport(
    file: SuiteFile,
    name: string,
    visited = new Set<string>(),
  ): Resolution | undefined {
    const key = `${file.path}\n${name}`;
    if (visited.has(key)) {
      return undefined;
    }
    if (visited.size > 0) {
      visited.add(key);
      return this.#findExport(file, name, visited);
    }
    // Only a search from the start is kept: inside another, a cycle may cut it short.
    if (!this.#exports.has(key)) {
      this.#exports.set(key, this.#findExport(file, name, visited.add(key)));
    }
    return this.#exports.get(key);
  }

  /** Looks for an export in the file and then behind its `export *`. */
  #findExport(file: SuiteFile, name: string, visited: Set<string>): Resolution | undefined {
    const own = file.index.exports.find(({ exported }) => exported === name);
    if (own !== undefined) {
      const { definition, passed } = this.#followExport(file, own, visited);
      return { definition, passed: [own, ...passed] };
    }
    for (const { star, target } of name === "default" ? [] : this.#starsOf(file)) {
      const found = this.resolveExport(target, name, visited);
      if (found !== undefined) {
        return { definition: found.definition, passed: [star, ...found.passed] };
      }
    }
    return undefined;
  }

  /**
   * Every name a file exports, those of its `export *` included.
   *
   * @param file - The file.
   * @returns The names.
   */
  exportedNames(file: SuiteFile): ReadonlySet<string> {
    const names = new Set<string>();
    // A set grows while it is walked, so each file behind a star is walked once.
    const modules = new Set([file]);
    for (const current of modules) {
      for (const { exported } of current.index.exports) {
        // `export *` leaves out the `default` of its module.
        if (exported !== "*" && (exported !== "default" || current === file)) {
          names.add(exported);
        }
      }
      for (const { target } of this.#starsOf(current)) {
        modules.add(target);
      }
    }
    return names;
  }

  /** Follows a name of a module, or the whole module with `null`. */
  #follow(target: SuiteFile | undefined, name: string | null, visited: Set<string>): Resolution {
    if (target === undefined) {
      return UNRESOLVED;
    }
    return name === null
      ? { definition: { kind: "module", file: target }, passed: [] }
      : (this.resolveExport(target, name, visited) ?? UNRESOLVED);
  }

  /** Follows what an export names. */
  #followExport(
    file: SuiteFile,
    { local, source }: IndexedExport,
    visited: Set<string>,
  ): Resolution {
    if (source !== null) {
      // `export * as ns from` has no local name.
      return this.#follow(this.moduleOf(file, source), local, visited);
    }
    return local === null ? UNRESOLVED : this.resolveName(file, local, visited);
  }

  /** The `export * from` of a file that lead to an indexed file. */
  #starsOf(file: SuiteFile): { star: IndexedExport; target: SuiteFile }[] {
    return file.index.exports.flatMap((star) => {
      const { exported, source } = star;
      const target = exported === "*" && source !== null ? this.moduleOf(file, source) : undefined;
      return target === undefined ? [] : [{ star, target }];
    });
  }
}
