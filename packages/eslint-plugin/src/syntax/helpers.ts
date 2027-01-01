import { AST_NODE_TYPES } from "@typescript-eslint/types";
import type { TSESTree } from "@typescript-eslint/types";
import {
  DESCRIBE_DECLARATIONS,
  EXPECT_CALLS,
  FRAMEWORK_MODULES,
  HOOK_DECLARATIONS,
  STEP_DECLARATIONS,
  TEST_DECLARATIONS,
} from "../defaults.js";
import { isFunctionNode, memberPath, propertyName, unwrap } from "./ast.js";
import { importsModule } from "./framework.js";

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

/** A definition of a name, as the scope analysis of typescript-eslint gives it. */
export interface NameDefinition {
  /** The `DefinitionType`, such as `Variable` or `ImportBinding`. */
  readonly type: string;
  /** The node that defines the name. */
  readonly node: TSESTree.Node;
  /** The declaration that contains it, if any. */
  readonly parent?: TSESTree.Node | null | undefined;
}

/**
 * The definitions of the variable an identifier refers to, empty when it is
 * unknown. The caller resolves the scopes, so this module never loads ESLint.
 */
export type DefinitionsOf = (identifier: TSESTree.Identifier) => readonly NameDefinition[];

/** A call on a name of the module: an import or a class of the file. */
export interface ModuleTarget {
  /** Whether the name is imported or is a module-level class of the same file. */
  readonly kind: "imported" | "own-class";
  /** The name, such as `login`, `LoginPage` or `pages.LoginPage`. */
  readonly target: string;
  /**
   * What is called on it: `open` or `header.open`; `null` for a direct call
   * and `undefined` when it cannot be told, as in `helpers[name]()` or `f().g()`.
   */
  readonly member: string | null | undefined;
}

/** A plain call to a named function of the same file, in any scope. */
export interface LocalTarget {
  readonly kind: "local";
  /** The called name. */
  readonly target: string;
  /** The function. */
  readonly fn: TSESTree.Node;
}

/**
 * The node a chain of calls and properties starts with: `login` in `login.page().open()`.
 *
 * @param node - The callee of a call, or any expression.
 * @returns The start, without wrappers.
 */
export function chainStart(node: TSESTree.Node): TSESTree.Node {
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

/**
 * What a callee names after the start of its chain.
 *
 * @param callee - The callee of a call.
 * @returns The member, as in {@link ModuleTarget}.
 */
export function memberOf(callee: TSESTree.Node): string | null | undefined {
  const names: string[] = [];
  let current = unwrap(callee);
  while (current.type === AST_NODE_TYPES.MemberExpression) {
    const { property } = current;
    const isPrivate = property.type === AST_NODE_TYPES.PrivateIdentifier;
    const name = isPrivate ? `#${property.name}` : propertyName(current);
    if (name === undefined) {
      return undefined;
    }
    names.unshift(name);
    current = unwrap(current.object);
  }
  if (current.type === AST_NODE_TYPES.CallExpression) {
    return undefined;
  }
  return names.length === 0 ? null : names.join(".");
}

/**
 * Whether a declaration is a statement of the module, exported or not.
 *
 * @param node - A declaration.
 * @returns `false` inside a function, a block or a namespace.
 */
export function isModuleLevel(node: TSESTree.Node): boolean {
  const { parent } = node;
  const isExport =
    parent?.type === AST_NODE_TYPES.ExportNamedDeclaration ||
    parent?.type === AST_NODE_TYPES.ExportDefaultDeclaration;
  return isExport || parent?.type === AST_NODE_TYPES.Program;
}

/** The only definition of the variable an identifier refers to, if any. */
function definitionOf(
  identifier: TSESTree.Identifier,
  definitionsOf: DefinitionsOf,
): NameDefinition | undefined {
  // Overload signatures have no body: the implementation is the definition.
  const defs = definitionsOf(identifier).filter(
    (def) => def.node.type !== AST_NODE_TYPES.TSDeclareFunction,
  );
  return defs.length === 1 ? defs[0] : undefined;
}

/** Whether a definition is a module-level name: an import, other than of a framework, or a class. */
function moduleKindOf(def: NameDefinition): ModuleTarget["kind"] | undefined {
  if (def.type === "ImportBinding") {
    const isHelperImport =
      def.parent?.type === AST_NODE_TYPES.ImportDeclaration &&
      !importsModule(def.parent.source.value, FRAMEWORK_SPECIFIERS);
    return isHelperImport ? "imported" : undefined;
  }
  return def.type === "ClassName" && isModuleLevel(def.node) ? "own-class" : undefined;
}

/** The function of `function f` or the unwrapped `init` of `const f = …`; only the `init` counts. */
function initOf(def: NameDefinition): TSESTree.Node | undefined {
  if (def.type === "FunctionName") {
    return def.node;
  }
  if (
    def.type !== "Variable" ||
    def.node.type !== AST_NODE_TYPES.VariableDeclarator ||
    def.node.id.type !== AST_NODE_TYPES.Identifier ||
    def.node.init === null
  ) {
    return undefined;
  }
  return unwrap(def.node.init);
}

/**
 * The class a `new` creates: imported, a member of an import (`new pages.X()`) or of the file.
 *
 * @param node - Any node, without wrappers.
 * @param member - What is called on the instance; see {@link ModuleTarget}.
 * @param definitionsOf - Resolves names.
 * @returns The target, or `undefined` for any other node or class.
 */
export function instanceTargetOf(
  node: TSESTree.Node,
  member: ModuleTarget["member"],
  definitionsOf: DefinitionsOf,
): ModuleTarget | undefined {
  if (node.type !== AST_NODE_TYPES.NewExpression) {
    return undefined;
  }
  const start = chainStart(node.callee);
  const path = memberPath(node.callee);
  if (start.type !== AST_NODE_TYPES.Identifier || path === undefined) {
    return undefined;
  }
  const def = definitionOf(start, definitionsOf);
  const kind = def === undefined ? undefined : moduleKindOf(def);
  return kind === undefined ? undefined : { kind, target: path.join("."), member };
}

/**
 * Classifies a call by the start of its chain (03-linter.md §11.3.1, E2E006):
 * a same-file helper is a plain call to a named function; an imported helper
 * starts with a name imported from a module other than the frameworks, with a
 * variable whose `init` is `new X(...)` of such a name, or with that `new`. It
 * also tells apart the classes of the file, which E2E006 does not follow.
 *
 * @param call - A call that is no action, assertion or declaration.
 * @param definitionsOf - Resolves names.
 * @returns Where the call goes, or `undefined` when it is none of those.
 */
export function helperTargetOf(
  call: TSESTree.CallExpression,
  definitionsOf: DefinitionsOf,
): LocalTarget | ModuleTarget | undefined {
  const start = chainStart(call.callee);
  const member = memberOf(call.callee);
  if (start.type !== AST_NODE_TYPES.Identifier) {
    return instanceTargetOf(start, member, definitionsOf);
  }
  const def = NON_HELPER_ROOTS.has(start.name) ? undefined : definitionOf(start, definitionsOf);
  if (def === undefined) {
    return undefined;
  }
  const kind = moduleKindOf(def);
  if (kind !== undefined) {
    return { kind, target: start.name, member };
  }
  const value = initOf(def);
  if (value === undefined) {
    return undefined;
  }
  const isFunction = isFunctionNode(value) || value.type === AST_NODE_TYPES.FunctionDeclaration;
  // A plain call `f()`; an IIFE is already the test's own code.
  return isFunction && unwrap(call.callee) === start
    ? { kind: "local", target: start.name, fn: value }
    : instanceTargetOf(value, member, definitionsOf);
}
