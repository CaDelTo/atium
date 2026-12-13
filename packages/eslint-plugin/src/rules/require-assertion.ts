import { AST_NODE_TYPES } from "@typescript-eslint/types";
import type { TSESTree } from "@typescript-eslint/types";
import { ASTUtils, TSESLint } from "@typescript-eslint/utils";
import { createRule } from "../create-rule.js";
import type { AtiumCatalogDocs } from "../create-rule.js";
import {
  DESCRIBE_DECLARATIONS,
  EXPECT_CALLS,
  FRAMEWORK_MODULES,
  HOOK_DECLARATIONS,
  REQUIRE_ASSERTION_DEFAULTS,
  STEP_DECLARATIONS,
  TEST_DECLARATIONS,
} from "../defaults.js";
import { readSettings } from "../settings.js";
import { actionOf } from "../syntax/actions.js";
import { assertionOf, createNameMatcher } from "../syntax/assertions.js";
import type { FunctionNode } from "../syntax/ast.js";
import { isFunctionNode, memberPath, unwrap } from "../syntax/ast.js";
import { testContextOf } from "../syntax/context.js";
import { importsModule } from "../syntax/framework.js";
import { classifyBlock } from "../syntax/structure.js";

/** Code of the rule that reports a test without enough assertions (03-linter.md §11.3, E2E006). */
export const RULE_REQUIRE_ASSERTION = "E2E006";

/** Options of `atium/require-assertion`. */
export interface RequireAssertionOptions {
  /** A test with at least one action and fewer assertions than this is reported. */
  readonly minAssertions: number;
}

/** Imports of the frameworks themselves, which are not helpers (03-linter.md §11.3.1, E2E006). */
const FRAMEWORK_SPECIFIERS = Object.values(FRAMEWORK_MODULES).flat();

/** Roots that are never helpers, even when imported from a fixtures file: `test`, `it`, `expect`… */
const NON_HELPER_ROOTS = new Set(
  [
    ...TEST_DECLARATIONS,
    ...DESCRIBE_DECLARATIONS,
    ...HOOK_DECLARATIONS,
    ...STEP_DECLARATIONS,
    ...EXPECT_CALLS,
  ].map((name) => name.split(".")[0]),
);

/** What the rule counts in one test. */
interface TestCounts {
  readonly callback: FunctionNode;
  actions: number;
  assertions: number;
  /** Calls that are neither actions, assertions nor declarations: maybe helpers. */
  readonly calls: TSESTree.CallExpression[];
}

/** Where a call goes, for E2E006: a helper of the same file, an imported helper or neither. */
type CallTarget =
  | { readonly kind: "local"; readonly fn: TSESTree.Node }
  | { readonly kind: "imported" }
  | undefined;

type ScopeOf = (node: TSESTree.Node) => TSESLint.Scope.Scope;

/** A function of any form, helpers declared with `function f` included. */
function isAnyFunction(node: TSESTree.Node): boolean {
  return isFunctionNode(node) || node.type === AST_NODE_TYPES.FunctionDeclaration;
}

/** The node a chain of calls and properties starts with: `login` in `login.page().open()`. */
function chainStart(node: TSESTree.Node): TSESTree.Node {
  let current = unwrap(node);
  while (
    current.type === AST_NODE_TYPES.MemberExpression ||
    current.type === AST_NODE_TYPES.CallExpression
  ) {
    current = unwrap(
      current.type === AST_NODE_TYPES.MemberExpression ? current.object : current.callee,
    );
  }
  return current;
}

/** The only definition of the variable an identifier refers to, if any. */
function definitionOf(
  identifier: TSESTree.Identifier,
  scopeOf: ScopeOf,
): TSESLint.Scope.Definition | undefined {
  const variable = ASTUtils.findVariable(scopeOf(identifier), identifier);
  // Overload signatures have no body: the implementation is the definition.
  const defs = variable?.defs.filter((def) => def.node.type !== AST_NODE_TYPES.TSDeclareFunction);
  return defs?.length === 1 ? defs[0] : undefined;
}

/** Whether a definition is an `import` of a module other than the frameworks. */
function isImportDefinition(def: TSESLint.Scope.Definition): boolean {
  return (
    def.type === TSESLint.Scope.DefinitionType.ImportBinding &&
    def.parent.type === AST_NODE_TYPES.ImportDeclaration &&
    !importsModule(def.parent.source.value, FRAMEWORK_SPECIFIERS)
  );
}

/** The function of `function f` or the unwrapped `init` of `const f = …`; only the `init` counts. */
function initOf(def: TSESLint.Scope.Definition): TSESTree.Node | undefined {
  if (def.type === TSESLint.Scope.DefinitionType.FunctionName) {
    return def.node;
  }
  if (
    def.type !== TSESLint.Scope.DefinitionType.Variable ||
    def.node.id.type !== AST_NODE_TYPES.Identifier ||
    def.node.init === null
  ) {
    return undefined;
  }
  return unwrap(def.node.init);
}

/** Whether the class of a `new` is an imported name, or starts with one (`new pages.LoginPage()`). */
function isImportedName(callee: TSESTree.Node, scopeOf: ScopeOf): boolean {
  const start = chainStart(callee);
  if (start.type !== AST_NODE_TYPES.Identifier || memberPath(callee) === undefined) {
    return false;
  }
  const def = definitionOf(start, scopeOf);
  return def !== undefined && isImportDefinition(def);
}

/** What an identifier is bound to: an import, the value of its definition, or nothing known. */
function bindingOf(
  identifier: TSESTree.Identifier,
  scopeOf: ScopeOf,
): TSESTree.Node | "imported" | undefined {
  if (NON_HELPER_ROOTS.has(identifier.name)) {
    return undefined;
  }
  const def = definitionOf(identifier, scopeOf);
  if (def === undefined) {
    return undefined;
  }
  return isImportDefinition(def) ? "imported" : initOf(def);
}

/**
 * Classifies a call by the start of its chain (03-linter.md §11.3.1, E2E006):
 * a same-file helper is a plain call to a named function; an imported helper
 * starts with a name imported from a module other than the frameworks, with
 * a variable whose `init` is `new X(...)` of such a name, or with that `new`.
 */
function targetOf(call: TSESTree.CallExpression, scopeOf: ScopeOf): CallTarget {
  const start = chainStart(call.callee);
  const value = start.type === AST_NODE_TYPES.Identifier ? bindingOf(start, scopeOf) : start;
  if (value === "imported") {
    return { kind: "imported" };
  }
  if (value?.type === AST_NODE_TYPES.NewExpression) {
    return isImportedName(value.callee, scopeOf) ? { kind: "imported" } : undefined;
  }
  // A plain call `f()` to a named function; an IIFE is already the test's own code.
  const isLocal =
    value !== undefined && value !== start && isAnyFunction(value) && unwrap(call.callee) === start;
  return isLocal ? { kind: "local", fn: value } : undefined;
}

/** Marks every function that contains an assertion, up to the first one already marked. */
function markAsserting(assertion: TSESTree.Node, asserting: Set<TSESTree.Node>): void {
  for (let node: TSESTree.Node = assertion; node.type !== AST_NODE_TYPES.Program;) {
    if (isAnyFunction(node)) {
      if (asserting.has(node)) {
        return;
      }
      asserting.add(node);
    }
    node = node.parent;
  }
}

/**
 * The assertions of a test, plus one per call to a same-file helper that
 * contains an assertion; `undefined` when the test calls an imported helper,
 * which E2E006b decides.
 */
function assertionsOf(
  counts: TestCounts,
  asserting: ReadonlySet<TSESTree.Node>,
  scopeOf: ScopeOf,
): number | undefined {
  let assertions = counts.assertions;
  for (const call of counts.calls) {
    const target = targetOf(call, scopeOf);
    if (target?.kind === "imported") {
      return undefined;
    }
    // A function declared inside the test is its own code, already counted.
    if (
      target?.kind === "local" &&
      asserting.has(target.fn) &&
      !isInside(target.fn, counts.callback)
    ) {
      assertions += 1;
    }
  }
  return assertions;
}

/** Whether a node lies within another one. */
function isInside(node: TSESTree.Node, container: TSESTree.Node): boolean {
  return node.range[0] >= container.range[0] && node.range[1] <= container.range[1];
}

/**
 * `atium/require-assertion` (E2E006): reports a test with at least one action
 * and fewer than `minAssertions` assertions (03-linter.md §11.3 and §11.3.1).
 * A call to a helper of the same file that contains an assertion counts as
 * one; a test that calls an imported helper is left to E2E006b.
 */
export const requireAssertion = createRule<
  [RequireAssertionOptions],
  "missingAssertion",
  AtiumCatalogDocs
>({
  name: "require-assertion",
  meta: {
    type: "suggestion",
    docs: {
      description: "Require assertions in tests that perform actions",
      code: RULE_REQUIRE_ASSERTION,
      severity: "warning",
      category: "assertions",
      confidence: "medium",
      source: "rule",
      recommended: true,
    },
    schema: [
      {
        type: "object",
        properties: {
          minAssertions: { type: "integer", minimum: 1 },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      missingAssertion:
        "This test has {{actions}} actions and {{assertions}} assertions, fewer than {{minAssertions}}. Check the outcome with expect() or .should(), or add your assertion helpers to settings.atium.assertFunctionNames.",
    },
  },
  defaultOptions: [REQUIRE_ASSERTION_DEFAULTS],
  create(context, [{ minAssertions }]) {
    const isAssertFunction = createNameMatcher(readSettings(context.settings).assertFunctionNames);
    const scopeOf: ScopeOf = (node) => context.sourceCode.getScope(node);
    const tests = new Map<TSESTree.CallExpression, TestCounts>();
    // Functions whose body contains an assertion, at any depth: helpers one level deep.
    const asserting = new Set<TSESTree.Node>();

    return {
      CallExpression(node) {
        const isAction = actionOf(node) !== undefined;
        const isAssertion = assertionOf(node, isAssertFunction) !== undefined;
        if (isAssertion) {
          // Every assertion of the file marks its functions, also outside tests.
          markAsserting(node, asserting);
        }
        const test = testContextOf(node)?.test;
        if (test === undefined) {
          return;
        }
        const counts = tests.get(test.node) ?? {
          callback: test.callback,
          actions: 0,
          assertions: 0,
          calls: [],
        };
        tests.set(test.node, counts);
        counts.actions += Number(isAction);
        counts.assertions += Number(isAssertion);
        if (!isAction && !isAssertion && classifyBlock(node) === undefined) {
          counts.calls.push(node);
        }
      },
      // Helpers may be declared after the test, so they are resolved at the end.
      "Program:exit"() {
        for (const counts of tests.values()) {
          const assertions =
            counts.actions === 0 ? undefined : assertionsOf(counts, asserting, scopeOf);
          if (assertions === undefined || assertions >= minAssertions) {
            continue;
          }
          const { callback } = counts;
          // The callback's header, as E2E005: inside the test, so the
          // fingerprint's titlePath includes it (§11.5).
          context.report({
            node: callback,
            loc: { start: callback.loc.start, end: callback.body.loc.start },
            messageId: "missingAssertion",
            data: {
              actions: String(counts.actions),
              assertions: String(assertions),
              minAssertions: String(minAssertions),
            },
          });
        }
      },
    };
  },
});
