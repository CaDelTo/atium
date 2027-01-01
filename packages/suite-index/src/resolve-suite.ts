import { HELPER_LEVELS } from "./defaults.js";
import type { IndexedHelper, IndexedHelperCall, IndexedTest } from "./file-index.js";
import type { ResolveModule } from "./module-resolver.js";
import type { Definition } from "./name-resolver.js";
import { NameResolver } from "./name-resolver.js";
import type {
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
  return files.map((file) => ({
    ...file,
    tests: file.index.tests.map((test) => suiteTestOf(test, callsByOwner)),
    calls: calls.get(file) ?? [],
    exports: file.index.exports.map((entry) => ({ export: entry, references: [] })),
  }));
}
