import { analyze, DefinitionType, ScopeType } from "@typescript-eslint/scope-manager";
import type { Scope } from "@typescript-eslint/scope-manager";
import { AST_NODE_TYPES } from "@typescript-eslint/types";
import type { TSESTree } from "@typescript-eslint/types";
import { FILE_READ_CALLS, FILE_WRITE_CALLS } from "./defaults.js";

/** A reference to a module `let` or `var` variable (E2E008). */
export interface ModuleReference {
  /** The identifier that refers to the variable. */
  readonly node: TSESTree.Node;
  /** The variable name. */
  readonly name: string;
  /** Whether the reference reads the variable; `x.id = 1` reads `x`. */
  readonly isRead: boolean;
  /** Whether the reference assigns the variable. */
  readonly isWrite: boolean;
}

/** A file a call reads or writes through a literal path (E2E008). */
export interface FileAccess {
  /** The path, as written. */
  readonly path: string;
  /** Whether the call writes the file. */
  readonly isWrite: boolean;
}

function isReassignable(definition: Scope["variables"][number]["defs"][number]): boolean {
  return (
    definition.type === DefinitionType.Variable &&
    (definition.parent.kind === "let" || definition.parent.kind === "var")
  );
}

/**
 * Every reference to a module variable declared with `let` or `var`. The
 * scope analysis of typescript-eslint resolves shadowing, so a local variable
 * with the same name is not one of them. It does not change the AST.
 *
 * @param program - The AST of the file.
 * @returns The references, in no particular order.
 */
export function moduleReferencesOf(program: TSESTree.Program): readonly ModuleReference[] {
  // No `lib`: its implicit type globals are never module variables.
  const { globalScope } = analyze(program, { sourceType: program.sourceType, lib: [] });
  if (globalScope === null) {
    return [];
  }
  // A script declares its module variables in the global scope; a module, in its module scope.
  const scopes = [
    globalScope,
    ...globalScope.childScopes.filter((scope) => scope.type === ScopeType.module),
  ];
  return scopes.flatMap((scope) =>
    scope.variables
      .filter((variable) => variable.defs.some(isReassignable))
      .flatMap((variable) =>
        variable.references.map((reference) => ({
          node: reference.identifier,
          name: variable.name,
          isRead: reference.isRead(),
          isWrite: reference.isWrite(),
        })),
      ),
  );
}

/** The name of a function called directly or as a method: `writeFile` in `fs.promises.writeFile()`. */
function calledName(callee: TSESTree.Expression): string | undefined {
  if (callee.type === AST_NODE_TYPES.Identifier) {
    return callee.name;
  }
  if (
    callee.type === AST_NODE_TYPES.MemberExpression &&
    !callee.computed &&
    callee.property.type === AST_NODE_TYPES.Identifier
  ) {
    return callee.property.name;
  }
  return undefined;
}

/** The text of a string literal or of a template literal without `${}`. */
function literalText(node: TSESTree.Node | undefined): string | undefined {
  if (node?.type === AST_NODE_TYPES.Literal && typeof node.value === "string") {
    return node.value;
  }
  if (node?.type === AST_NODE_TYPES.TemplateLiteral && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? undefined;
  }
  return undefined;
}

/**
 * The file a call reads or writes, when it is one of the calls of
 * `defaults.ts` and its first argument is a literal path (03-linter.md §11.4).
 *
 * @param call - Any call.
 * @returns The access, or `undefined` for any other call.
 */
export function fileAccessOf(call: TSESTree.CallExpression): FileAccess | undefined {
  const name = calledName(call.callee);
  const isWrite = FILE_WRITE_CALLS.some((write) => write === name);
  if (!isWrite && !FILE_READ_CALLS.some((read) => read === name)) {
    return undefined;
  }
  const path = literalText(call.arguments[0]);
  // An empty path names no file.
  return path === undefined || path === "" ? undefined : { path, isWrite };
}
