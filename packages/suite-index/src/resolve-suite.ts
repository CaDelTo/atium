import { HELPER_LEVELS } from "./defaults.js";
import type { IndexedExport, IndexedHelper, IndexedHelperCall, IndexedTest } from "./file-index.js";
import type { ResolveModule } from "./module-resolver.js";
import type { Definition } from "./name-resolver.js";
import { NameResolver } from "./name-resolver.js";
import { sortedNames } from "./sorted-names.js";
import type {
  ExportReference,
  HelperRef,
  ReachedHelper,
  ResolvedCall,
  ResolvedSuiteFile,
  SuiteFile,
  SuiteTest,
} from "./suite-index.js";

/** The helper a definition is, or its `member`; `null` when `helpers` does not have it. */
function helperIn(definition: Definition | undefined, member?: string): HelperRef | null {
  if (definition?.kind !== "local") {
    return null;
  }
  const { file, name } = definition;
  const helper = file.index.helpers.find((candidate) =>
    member === undefined
      ? candidate.className === null && candidate.name === name
      : candidate.className === name && candidate.name === member,
  );
  return helper === undefined ? null : { file: file.path, helper };
}

/** The helper a call goes to, or `null` when it is unknown. */
function helperOf(
  file: SuiteFile,
  { target, member }: IndexedHelperCall,
  names: NameResolver,
): HelperRef | null {
  if (target === null) {
    return null;
  }
  const [first = "", ...rest] = [target, member ?? []].flat().join(".").split(".");
  let { definition } = names.resolveName(file, first);
  while (definition?.kind === "module") {
    const exported = rest.shift();
    definition =
      exported === undefined
        ? undefined
        : names.resolveExport(definition.file, exported)?.definition;
  }
  // What is left is the member of a class; two are a property of one.
  return rest.length > 1 ? null : helperIn(definition, rest[0]);
}

/** The calls that E2E006b follows, by the test or helper that makes them. */
type CallsByOwner = ReadonlyMap<IndexedTest | IndexedHelper, readonly ResolvedCall[]>;

function groupByOwner(resolved: ReadonlyMap<SuiteFile, readonly ResolvedCall[]>): CallsByOwner {
  const entries = [...resolved].flatMap(([{ index }, calls]) =>
    calls
      .filter(({ call }) => call.kind === "helper")
      .flatMap((entry) =>
        [index.tests[entry.call.test ?? -1], index.helpers[entry.call.helper ?? -1]]
          .filter((owner) => owner !== undefined)
          .map((owner) => ({ owner, entry })),
      ),
  );
  const byOwner = new Map<IndexedTest | IndexedHelper, ResolvedCall[]>();
  for (const { owner, entry } of entries) {
    const calls = byOwner.get(owner);
    if (calls === undefined) {
      byOwner.set(owner, [entry]);
    } else {
      calls.push(entry);
    }
  }
  return byOwner;
}

function suiteTestOf(test: IndexedTest, calls: CallsByOwner): SuiteTest {
  const helpers = new Map<IndexedHelper, ReachedHelper>();
  let hasUnknownCalls = false;
  let current = calls.get(test) ?? [];
  for (let level = 1; level <= HELPER_LEVELS; level += 1) {
    const next: ResolvedCall[] = [];
    for (const { helper: ref } of current) {
      if (ref === null) {
        hasUnknownCalls = true;
      } else if (!helpers.has(ref.helper)) {
        helpers.set(ref.helper, { ...ref, level });
        next.push(...(calls.get(ref.helper) ?? []));
      }
    }
    current = next;
  }
  return { test, helpers: [...helpers.values()], hasUnknownCalls };
}

/** The exports of a module that one import or re-export uses. */
interface Use extends Omit<ExportReference, "file"> {
  readonly source: string;
  /** The used name, `*` for `export *` and `null` for the whole module. */
  readonly name: string | null;
}

/** What a file uses from other modules: its imports and then its re-exports. */
function usesOf({ index }: SuiteFile): readonly Use[] {
  return [
    ...index.imports.flatMap(({ source, bindings }) =>
      bindings.map(({ imported, typeOnly }): Use => {
        const name = imported === "*" ? null : imported;
        return { source, name, kind: "import", typeOnly };
      }),
    ),
    ...index.exports.flatMap(({ exported, local, source, typeOnly }): Use[] => {
      const name = exported === "*" ? "*" : local;
      return source === null ? [] : [{ source, name, kind: "re-export", typeOnly }];
    }),
  ];
}

/** The names of its module that a use takes. */
function namesUsedBy(file: SuiteFile, { source, name }: Use, names: NameResolver): string[] {
  if (name !== null && name !== "*") {
    return [name];
  }
  const target = names.moduleOf(file, source);
  const all = target === undefined ? [] : [...names.exportedNames(target)];
  return name === null
    ? all
    : all.filter((candidate) => {
        // An own export or an earlier `export *` with the same name hides it.
        const first = names.resolveExport(file, candidate)?.passed[0];
        return first?.exported === "*" && first.source === source;
      });
}

/** The exports a use counts in, once each. */
function exportsUsedBy(file: SuiteFile, use: Use, names: NameResolver): ReadonlySet<IndexedExport> {
  const target = names.moduleOf(file, use.source);
  if (target === undefined) {
    return new Set();
  }
  return new Set(
    namesUsedBy(file, use, names).flatMap((name) => {
      const passed = names.resolveExport(target, name)?.passed ?? [];
      // A re-export counts only in the export it re-exports, not in those behind it.
      const end = passed.findIndex(({ exported }) => exported !== "*") + 1;
      return use.kind === "import" ? passed : passed.slice(0, end);
    }),
  );
}

/** The export that a name leads to: overloads, or a value and a type, may share it. */
function firstNamedAs(entry: IndexedExport, { index }: SuiteFile): IndexedExport {
  const named = index.exports.find(({ exported }) => exported === entry.exported);
  return entry.exported === "*" ? entry : (named ?? entry);
}

/** The references to each export a name leads to, by file. */
function referencesIn(
  files: Iterable<SuiteFile>,
  names: NameResolver,
): ReadonlyMap<IndexedExport, readonly ExportReference[]> {
  const references = new Map<IndexedExport, ExportReference[]>();
  for (const file of files) {
    for (const use of usesOf(file)) {
      const reference = { file: file.path, kind: use.kind, typeOnly: use.typeOnly };
      for (const used of exportsUsedBy(file, use, names)) {
        const list = references.get(used);
        if (list === undefined) {
          references.set(used, [reference]);
        } else {
          list.push(reference);
        }
      }
    }
  }
  return references;
}

/**
 * Follows imports, re-exports and calls between the files of a suite
 * (03-linter.md §11.4). Pure: it only reads the indexes, and what it tells of
 * each file does not depend on the order of `files`.
 *
 * @param files - The indexed files, with different paths.
 * @param resolveModule - Finds the file of an import.
 * @returns The same files, in the same order, with what the others tell.
 */
export function resolveSuite(
  files: readonly SuiteFile[],
  resolveModule: ResolveModule,
): readonly ResolvedSuiteFile[] {
  const byPath = new Map(files.map((file) => [file.path, file]));
  const names = new NameResolver(byPath, resolveModule);
  const calls = new Map(
    files.map((file) => [
      file,
      file.index.helperCalls.map((call) => ({ call, helper: helperOf(file, call, names) })),
    ]),
  );
  const callsByOwner = groupByOwner(calls);
  const sorted = sortedNames([...byPath.keys()]).flatMap((file) => byPath.get(file) ?? []);
  const references = referencesIn(sorted, names);
  return files.map((file) => ({
    ...file,
    tests: file.index.tests.map((test) => suiteTestOf(test, callsByOwner)),
    calls: calls.get(file) ?? [],
    exports: file.index.exports.map((entry) => ({
      export: entry,
      references: references.get(firstNamedAs(entry, file)) ?? [],
    })),
  }));
}
