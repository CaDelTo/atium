import {
  chainStart,
  classifyBlock,
  helperTargetOf,
  instanceTargetOf,
  isFunctionNode,
  isModuleLevel,
  memberOf,
} from "@atium/eslint-plugin/syntax";
import type { DefinitionsOf, LocalTarget, ModuleTarget } from "@atium/eslint-plugin/syntax";
import { AST_NODE_TYPES } from "@typescript-eslint/types";
import type { TSESTree } from "@typescript-eslint/types";
import type { IndexedHelperCall } from "./file-index.js";

/** Where a call goes; see {@link IndexedHelperCall}. */
type Destination = Pick<IndexedHelperCall, "target" | "member">;

/** A helper that names cannot identify. */
const UNKNOWN: Destination = { target: null, member: null };

/** The member of a class that gives its `this` to a node; arrow functions keep the outer one. */
function thisMemberOf(
  node: TSESTree.Node,
): TSESTree.MethodDefinition | TSESTree.PropertyDefinition | undefined {
  for (let current = node; current.type !== AST_NODE_TYPES.Program; current = current.parent) {
    if (
      current.type === AST_NODE_TYPES.MethodDefinition ||
      current.type === AST_NODE_TYPES.PropertyDefinition
    ) {
      return current;
    }
    const { parent } = current;
    const ownThis =
      current.type === AST_NODE_TYPES.FunctionDeclaration ||
      (current.type === AST_NODE_TYPES.FunctionExpression &&
        parent.type !== AST_NODE_TYPES.MethodDefinition &&
        parent.type !== AST_NODE_TYPES.PropertyDefinition);
    if (ownThis) {
      return undefined;
    }
  }
  return undefined;
}

/** The value `name = …` or, in the constructor, `this.name = …` gives to a property of a class. */
function propertyValueOf(body: TSESTree.ClassBody, name: string): TSESTree.Node | undefined {
  for (const member of body.body) {
    if (
      member.type === AST_NODE_TYPES.PropertyDefinition &&
      member.value !== null &&
      !member.computed &&
      member.key.type === AST_NODE_TYPES.Identifier &&
      member.key.name === name
    ) {
      return member.value;
    }
    if (member.type === AST_NODE_TYPES.MethodDefinition && member.kind === "constructor") {
      for (const statement of member.value.body?.body ?? []) {
        const assignment =
          statement.type === AST_NODE_TYPES.ExpressionStatement ? statement.expression : undefined;
        if (
          assignment?.type === AST_NODE_TYPES.AssignmentExpression &&
          chainStart(assignment.left).type === AST_NODE_TYPES.ThisExpression &&
          memberOf(assignment.left) === name
        ) {
          return assignment.right;
        }
      }
    }
  }
  return undefined;
}

/** The target of a call on `this` in a member of a module-level class. */
function thisTargetOf(
  call: TSESTree.CallExpression,
  definitionsOf: DefinitionsOf,
): ModuleTarget | undefined {
  const body = thisMemberOf(call)?.parent;
  const owner = body?.parent;
  if (owner?.type !== AST_NODE_TYPES.ClassDeclaration || owner.id === null) {
    return undefined;
  }
  if (!isModuleLevel(owner)) {
    return undefined;
  }
  const member = memberOf(call.callee);
  const [property, ...rest] = member?.split(".") ?? [];
  if (body === undefined || property === undefined || rest.length === 0) {
    return { kind: "own-class", target: owner.id.name, member };
  }
  const value = propertyValueOf(body, property);
  return value && instanceTargetOf(value, rest.join("."), definitionsOf);
}

function isDescribeCallback({ parent }: TSESTree.Node): boolean {
  return (
    parent?.type === AST_NODE_TYPES.CallExpression && classifyBlock(parent)?.kind === "describe"
  );
}

/** A named function of the file is a helper, unless it is code of the test, helper or hook that declares it. */
function localDestinationOf({ target, fn }: LocalTarget): Destination | undefined {
  const declaration = fn.type === AST_NODE_TYPES.FunctionDeclaration ? fn : declarationOf(fn);
  if (isModuleLevel(declaration)) {
    return { target, member: null };
  }
  for (let node = declaration.parent; node; node = node.parent) {
    const isFunction = node.type === AST_NODE_TYPES.FunctionDeclaration || isFunctionNode(node);
    if (isFunction && !isDescribeCallback(node)) {
      return undefined;
    }
  }
  return UNKNOWN;
}

/** The `const` statement of a function that is the value of a variable. */
function declarationOf(fn: TSESTree.Node): TSESTree.Node {
  let node = fn;
  while (node.type !== AST_NODE_TYPES.VariableDeclaration && node.parent) {
    node = node.parent;
  }
  return node;
}

/**
 * Where a call goes when it calls a helper (03-linter.md §11.4, `helperCalls`).
 *
 * @param call - A call that declares no test, describe, hook or step.
 * @param definitionsOf - Resolves names with the scopes of the file.
 * @returns The destination, with a `null` target for a helper that names
 * cannot identify, or `undefined` for any other call.
 */
export function helperDestinationOf(
  call: TSESTree.CallExpression,
  definitionsOf: DefinitionsOf,
): Destination | undefined {
  const target =
    chainStart(call.callee).type === AST_NODE_TYPES.ThisExpression
      ? thisTargetOf(call, definitionsOf)
      : helperTargetOf(call, definitionsOf);
  if (target === undefined) {
    return undefined;
  }
  if (target.kind === "local") {
    return localDestinationOf(target);
  }
  return target.member === undefined ? UNKNOWN : { target: target.target, member: target.member };
}
