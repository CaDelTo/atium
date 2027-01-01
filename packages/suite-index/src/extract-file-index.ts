import {
  actionOf,
  assertionOf,
  baseQuery,
  calleePath,
  classifyBlock,
  classifyLocator,
  createNameMatcher,
  detectFramework,
  isGetByMethod,
  locatorOf,
  normalizeSelector,
  selectorText,
  testContextOf,
  titlePathOf,
} from "@atium/eslint-plugin/syntax";
import type {
  Action,
  Assertion,
  DefinitionsOf,
  Framework,
  LocatorQuery,
  NameMatcher,
  TestBlock,
} from "@atium/eslint-plugin/syntax";
import { analyze } from "@typescript-eslint/scope-manager";
import type { ScopeManager } from "@typescript-eslint/scope-manager";
import { AST_NODE_TYPES } from "@typescript-eslint/types";
import type { TSESTree } from "@typescript-eslint/types";
import { callsOf } from "./calls.js";
import { exportsOf, fixturesOf, helpersOf, importsOf } from "./declarations.js";
import type { HelperDeclaration } from "./declarations.js";
import { FILE_INDEX_SCHEMA_VERSION } from "./file-index.js";
import type {
  FileIndex,
  IndexedDescribe,
  IndexedExport,
  IndexedFixture,
  IndexedHelper,
  IndexedHelperCall,
  IndexedLocator,
  IndexedTest,
} from "./file-index.js";
import { helperDestinationOf } from "./helper-calls.js";
import { fileAccessOf, moduleReferencesOf } from "./module-state.js";
import { positionOf } from "./position.js";
import { sortedNames } from "./sorted-names.js";

/** The `settings.atium` of the file that change its index (03-linter.md §11.1). */
export interface ExtractFileIndexOptions {
  /** `settings.atium.framework`; when absent, it is detected from the imports. */
  readonly framework?: Framework | undefined;
  /** `settings.atium.assertFunctionNames`: helpers that count as an assertion. */
  readonly assertFunctionNames: readonly string[];
  /** `settings.atium.i18n`: whether selectors by visible text drop a level. */
  readonly i18n: boolean;
}

type Mutable<T> = {
  -readonly [K in keyof T]: T[K] extends readonly (infer U)[] ? U[] : T[K];
};

/** What the extraction reads from each call. */
interface Reader {
  readonly source: string;
  readonly i18n: boolean;
  readonly isAssertFunction: NameMatcher;
  readonly definitionsOf: DefinitionsOf;
}

function levelOf(query: LocatorQuery, reader: Reader): IndexedTest["actions"][number]["level"] {
  return classifyLocator(query, { i18n: reader.i18n }) ?? null;
}

/** The nearest locator query in the chain of a call, the call itself included. */
function nearestQuery(call: TSESTree.CallExpression): LocatorQuery | undefined {
  const own = locatorOf(call);
  return own?.kind === "query" ? own : baseQuery(call);
}

function rangeOf(node: TSESTree.Node): IndexedTest["range"] {
  return { start: positionOf(node.loc.start), end: positionOf(node.loc.end) };
}

function newTest(block: TestBlock): Mutable<IndexedTest> {
  const { titles, fullTitle, isStatic } = titlePathOf(block);
  return {
    titlePath: [...titles],
    fullTitle,
    isStatic,
    range: rangeOf(block.node),
    actions: [],
    assertions: [],
    calls: [],
    moduleReads: [],
    moduleWrites: [],
    fileReads: [],
    fileWrites: [],
  };
}

/**
 * The selector of a query, normalized for E2E007. The argument of a `getBy*`
 * is a role, a text or a test id, not a selector, so it stays as written.
 */
function selectorOf(query: LocatorQuery): string | null {
  const text = selectorText(query);
  if (text === undefined) {
    return null;
  }
  return query.framework === "playwright" && isGetByMethod(query.method)
    ? text
    : normalizeSelector(text);
}

function locatorEntry(query: LocatorQuery, reader: Reader): IndexedLocator {
  const { node } = query;
  return {
    method: query.method,
    framework: query.framework,
    selector: selectorOf(query),
    level: levelOf(query, reader),
    location: positionOf(node.loc.start),
    code: reader.source.slice(node.range[0], node.range[1]),
    testTitlePath: testContextOf(node)?.titles ?? null,
  };
}

/** What a call inside a test or a helper tells about it. */
interface CallFacts {
  readonly call: TSESTree.CallExpression;
  readonly action: Action | undefined;
  readonly assertion: Assertion | undefined;
  /** Whether the call declares a test, a describe, a hook or a step. */
  readonly isDeclaration: boolean;
  /** The dotted name of a call that is no action, assertion, locator or declaration. */
  readonly other: string | undefined;
}

function factsOf(call: TSESTree.CallExpression, reader: Reader): CallFacts {
  const action = actionOf(call);
  const assertion = assertionOf(call, reader.isAssertFunction);
  const isDeclaration = classifyBlock(call) !== undefined;
  const isOther = !isDeclaration && (action ?? assertion ?? locatorOf(call)) === undefined;
  return { call, action, assertion, isDeclaration, other: isOther ? calleePath(call) : undefined };
}

function addCall(calls: string[], name: string | undefined): void {
  if (name !== undefined && !calls.includes(name)) {
    calls.push(name);
  }
}

/** Adds what a call inside a test tells about it. */
function addToTest(
  test: Mutable<IndexedTest>,
  { call, action, assertion, other }: CallFacts,
  reader: Reader,
): void {
  if (action !== undefined) {
    const query = nearestQuery(call);
    test.actions.push({
      name: action.name,
      level: query === undefined ? null : levelOf(query, reader),
    });
  }
  if (assertion !== undefined) {
    test.assertions.push({
      kind: assertion.kind,
      name: assertion.name,
      location: positionOf(call.loc.start),
    });
  }
  addCall(test.calls, other);
  const file = fileAccessOf(call);
  if (file !== undefined) {
    (file.isWrite ? test.fileWrites : test.fileReads).push(file.path);
  }
}

/** The helpers of the file, by the function that holds the body of each. */
function newHelpers(
  declarations: readonly HelperDeclaration[],
  exports: readonly IndexedExport[],
): Map<TSESTree.Node, Mutable<IndexedHelper>> {
  const exported = new Set(
    exports.flatMap((entry) =>
      entry.source === null && entry.local !== null ? [entry.local] : [],
    ),
  );
  return new Map(
    declarations.map(({ name, className, node, fn }) => [
      fn,
      {
        name,
        className,
        exported: exported.has(className ?? name),
        range: rangeOf(node),
        assertions: 0,
        calls: [],
      },
    ]),
  );
}

/** The helper whose body contains a node. */
function helperOf(
  node: TSESTree.Node,
  helpers: ReadonlyMap<TSESTree.Node, Mutable<IndexedHelper>>,
): Mutable<IndexedHelper> | undefined {
  let current = node;
  // ESLint sets the `parent` of the Program to `null`, so the walk stops at its type.
  while (current.type !== AST_NODE_TYPES.Program) {
    const helper = helpers.get(current);
    if (helper !== undefined) {
      return helper;
    }
    current = current.parent;
  }
  return undefined;
}

/** Adds what a call inside a helper tells about it. */
function addToHelper(helper: Mutable<IndexedHelper>, { assertion, other }: CallFacts): void {
  if (assertion !== undefined) {
    helper.assertions += 1;
  }
  addCall(helper.calls, other);
}

type Tests = Map<TSESTree.CallExpression, Mutable<IndexedTest>>;

/** The test that contains a node; a node in a `test.step` belongs to its test. */
function testOf(node: TSESTree.Node, tests: Tests): Mutable<IndexedTest> | undefined {
  const context = testContextOf(node);
  return context === undefined ? undefined : tests.get(context.test.node);
}

/** Adds to each test the module variables it reads and writes, and sorts its module and file state. */
function completeState(scopes: ScopeManager, tests: Tests): void {
  // Without tests no reference can count.
  for (const reference of tests.size === 0 ? [] : moduleReferencesOf(scopes)) {
    const test = testOf(reference.node, tests);
    if (test !== undefined) {
      if (reference.isRead) {
        test.moduleReads.push(reference.name);
      }
      if (reference.isWrite) {
        test.moduleWrites.push(reference.name);
      }
    }
  }
  for (const test of tests.values()) {
    test.moduleReads = sortedNames(test.moduleReads);
    test.moduleWrites = sortedNames(test.moduleWrites);
    test.fileReads = sortedNames(test.fileReads);
    test.fileWrites = sortedNames(test.fileWrites);
  }
}

/** A call to a helper, with the test and the helper that contain it. */
interface HelperCall extends Pick<IndexedHelperCall, "target" | "member" | "kind"> {
  readonly test: IndexedTest | undefined;
  readonly helper: IndexedHelper | undefined;
}

/** What the extraction collects while it walks the calls of the file. */
interface Collected {
  readonly tests: Tests;
  readonly helpers: ReadonlyMap<TSESTree.Node, Mutable<IndexedHelper>>;
  readonly locators: IndexedLocator[];
  readonly describes: IndexedDescribe[];
  readonly fixtures: IndexedFixture[];
  readonly helperCalls: HelperCall[];
}

function kindOf({ action, assertion }: CallFacts): IndexedHelperCall["kind"] {
  if (action !== undefined) {
    return "action";
  }
  return assertion === undefined ? "helper" : "assertion";
}

/** The definitions of each name of the file, by the identifier that refers to it. */
function definitionsIn(scopes: ScopeManager): DefinitionsOf {
  const variables = new Map(
    scopes.scopes.flatMap((scope) =>
      scope.references.map((reference) => [reference.identifier, reference.resolved] as const),
    ),
  );
  return (identifier) => variables.get(identifier)?.defs ?? [];
}

/** The position of each item of a list; `null` for an item that is not in it. */
function positionsIn<T>(items: Iterable<T>): (item: T | undefined) => number | null {
  const positions = new Map<T | undefined, number>([...items].map((item, index) => [item, index]));
  return (item) => positions.get(item) ?? null;
}

/** Adds a call to a helper, if it is one. */
function addHelperCall(
  { helperCalls }: Collected,
  { facts, ...owner }: Pick<HelperCall, "test" | "helper"> & { readonly facts: CallFacts },
  reader: Reader,
): void {
  const destination = facts.isDeclaration
    ? undefined
    : helperDestinationOf(facts.call, reader.definitionsOf);
  const kind = kindOf(facts);
  // An action or assertion matters only as a reference to its target.
  if (destination !== undefined && (kind === "helper" || destination.target !== null)) {
    helperCalls.push({ ...destination, kind, ...owner });
  }
}

/** Adds what one call of the file tells: a test, a describe, fixtures, a locator, a test or helper step. */
function indexCall(call: TSESTree.CallExpression, collected: Collected, reader: Reader): void {
  const block = classifyBlock(call);
  if (block?.kind === "test") {
    collected.tests.set(call, newTest(block));
  } else if (block?.kind === "describe") {
    collected.describes.push({ titlePath: [...titlePathOf(block).titles], range: rangeOf(call) });
  }
  collected.fixtures.push(...fixturesOf(call));
  const locator = locatorOf(call);
  if (locator?.kind === "query") {
    collected.locators.push(locatorEntry(locator, reader));
  }
  const facts = factsOf(call, reader);
  const test = testOf(call, collected.tests);
  if (test !== undefined) {
    addToTest(test, facts, reader);
  }
  const helper = collected.helpers.size === 0 ? undefined : helperOf(call, collected.helpers);
  if (helper !== undefined) {
    addToHelper(helper, facts);
  }
  addHelperCall(collected, { facts, test, helper }, reader);
}

/**
 * Extracts the index of one file (03-linter.md §11.4). Pure: it reads the AST
 * without changing it, never throws and gives the same index for the same
 * source and options.
 *
 * @param program - The AST of the file, from the parser of typescript-eslint,
 * with the `parent` of every node set, as ESLint leaves it.
 * @param source - The source text the AST was parsed from.
 * @param options - The settings of the file.
 * @returns The index of the file.
 */
export function extractFileIndex(
  program: TSESTree.Program,
  source: string,
  options: ExtractFileIndexOptions,
): FileIndex {
  // No `lib`: its implicit type globals are never names of the file.
  const scopes = analyze(program, { sourceType: program.sourceType, lib: [] });
  const reader: Reader = {
    source,
    i18n: options.i18n,
    isAssertFunction: createNameMatcher(options.assertFunctionNames),
    definitionsOf: definitionsIn(scopes),
  };
  const exports = exportsOf(program);
  const collected: Collected = {
    tests: new Map(),
    helpers: newHelpers(helpersOf(program), exports),
    locators: [],
    describes: [],
    fixtures: [],
    helperCalls: [],
  };
  for (const call of callsOf(program)) {
    indexCall(call, collected, reader);
  }
  completeState(scopes, collected.tests);
  const testPosition = positionsIn<IndexedTest>(collected.tests.values());
  const helperPosition = positionsIn<IndexedHelper>(collected.helpers.values());
  return {
    schemaVersion: FILE_INDEX_SCHEMA_VERSION,
    framework: detectFramework(program, options.framework) ?? null,
    tests: [...collected.tests.values()],
    locators: collected.locators,
    describes: collected.describes,
    helpers: [...collected.helpers.values()],
    fixtures: collected.fixtures,
    imports: importsOf(program),
    exports,
    helperCalls: collected.helperCalls.map(({ test, helper, ...call }) => ({
      ...call,
      test: testPosition(test),
      helper: helperPosition(helper),
    })),
  };
}
