import { AST_NODE_TYPES } from "@typescript-eslint/types";
import type { TSESTree } from "@typescript-eslint/types";
import type { IndexedExport, IndexedFixture, IndexedImport } from "./file-index.js";
import { positionOf } from "./position.js";

/** A function a helper runs: its body holds the calls and assertions of the helper. */
type HelperFunction =
  TSESTree.ArrowFunctionExpression | TSESTree.FunctionDeclaration | TSESTree.FunctionExpression;

/** A module-level function or a function member of a module-level class. */
export interface HelperDeclaration {
  /** The function or member name. */
  readonly name: string;
  /** The class of a member; `null` for a function. */
  readonly className: string | null;
  /** The node whose range is the range of the helper. */
  readonly node: TSESTree.Node;
  /** The function that holds its body. */
  readonly fn: HelperFunction;
}

/** The text of an identifier or a string literal, as in `export { a as "b" }`. */
function nameOf(node: TSESTree.Identifier | TSESTree.StringLiteral): string {
  return node.type === AST_NODE_TYPES.Identifier ? node.name : node.value;
}

/** The name of a property or class member key; `undefined` when computed or private. */
function keyName(key: TSESTree.Node, computed: boolean): string | undefined {
  if (computed) {
    return undefined;
  }
  if (key.type === AST_NODE_TYPES.Identifier) {
    return key.name;
  }
  // An empty name names nothing a reference could find.
  return key.type === AST_NODE_TYPES.Literal && typeof key.value === "string" && key.value !== ""
    ? key.value
    : undefined;
}

function isFunctionValue(
  node: TSESTree.Node | null,
): node is TSESTree.ArrowFunctionExpression | TSESTree.FunctionExpression {
  return (
    node?.type === AST_NODE_TYPES.ArrowFunctionExpression ||
    node?.type === AST_NODE_TYPES.FunctionExpression
  );
}

/**
 * The `import` declarations of a file (03-linter.md §11.4).
 *
 * @param program - The AST of the file.
 * @returns The imports, in source order.
 */
export function importsOf(program: TSESTree.Program): IndexedImport[] {
  return program.body
    .filter((statement) => statement.type === AST_NODE_TYPES.ImportDeclaration)
    .map((statement) => {
      const typeOnly = statement.importKind === "type";
      return {
        source: statement.source.value,
        typeOnly,
        bindings: statement.specifiers.map((specifier) => {
          switch (specifier.type) {
            case AST_NODE_TYPES.ImportDefaultSpecifier:
              return { imported: "default", local: specifier.local.name, typeOnly };
            case AST_NODE_TYPES.ImportNamespaceSpecifier:
              return { imported: "*", local: specifier.local.name, typeOnly };
            case AST_NODE_TYPES.ImportSpecifier:
              return {
                imported: nameOf(specifier.imported),
                local: specifier.local.name,
                typeOnly: typeOnly || specifier.importKind === "type",
              };
          }
        }),
      };
    });
}

/** The names a declaration exports; of a variable, only its simple identifiers. */
function declaredNames(declaration: TSESTree.NamedExportDeclarations): string[] {
  if (declaration.type === AST_NODE_TYPES.VariableDeclaration) {
    return declaration.declarations.flatMap((declarator) =>
      declarator.id.type === AST_NODE_TYPES.Identifier ? [declarator.id.name] : [],
    );
  }
  if (declaration.type === AST_NODE_TYPES.TSModuleDeclaration) {
    return declaration.id.type === AST_NODE_TYPES.Identifier ? [declaration.id.name] : [];
  }
  return declaration.id === null ? [] : [declaration.id.name];
}

function isTypeDeclaration(node: TSESTree.Node): boolean {
  return (
    node.type === AST_NODE_TYPES.TSInterfaceDeclaration ||
    node.type === AST_NODE_TYPES.TSTypeAliasDeclaration
  );
}

function namedExports(statement: TSESTree.ExportNamedDeclaration): IndexedExport[] {
  const typeOnly = statement.exportKind === "type";
  const { declaration } = statement;
  if (declaration !== null) {
    return declaredNames(declaration).map((name) => ({
      exported: name,
      local: name,
      source: null,
      typeOnly: typeOnly || isTypeDeclaration(declaration),
    }));
  }
  const source = statement.source?.value ?? null;
  return statement.specifiers.map((specifier) => ({
    exported: nameOf(specifier.exported),
    local: nameOf(specifier.local),
    source,
    typeOnly: typeOnly || specifier.exportKind === "type",
  }));
}

/** The local name `export default` exports: an identifier or a named function or class. */
function defaultLocal(
  declaration: TSESTree.ExportDefaultDeclaration["declaration"],
): string | null {
  if (declaration.type === AST_NODE_TYPES.Identifier) {
    return declaration.name;
  }
  const named =
    declaration.type === AST_NODE_TYPES.ClassDeclaration ||
    declaration.type === AST_NODE_TYPES.FunctionDeclaration ||
    declaration.type === AST_NODE_TYPES.TSInterfaceDeclaration;
  return named ? (declaration.id?.name ?? null) : null;
}

/**
 * The names a file exports (03-linter.md §11.4).
 *
 * @param program - The AST of the file.
 * @returns The exports, in source order.
 */
export function exportsOf(program: TSESTree.Program): IndexedExport[] {
  return program.body.flatMap((statement): IndexedExport[] => {
    if (statement.type === AST_NODE_TYPES.ExportNamedDeclaration) {
      return namedExports(statement);
    }
    if (statement.type === AST_NODE_TYPES.ExportAllDeclaration) {
      return [
        {
          exported: statement.exported === null ? "*" : nameOf(statement.exported),
          local: null,
          source: statement.source.value,
          typeOnly: statement.exportKind === "type",
        },
      ];
    }
    if (statement.type === AST_NODE_TYPES.ExportDefaultDeclaration) {
      return [
        {
          exported: "default",
          local: defaultLocal(statement.declaration),
          source: null,
          typeOnly: isTypeDeclaration(statement.declaration),
        },
      ];
    }
    return [];
  });
}

/** The function members of a class: methods and properties whose value is a function. */
function membersOf(declaration: TSESTree.ClassDeclaration, className: string): HelperDeclaration[] {
  return declaration.body.body.flatMap((member): HelperDeclaration[] => {
    const isMethod =
      member.type === AST_NODE_TYPES.MethodDefinition &&
      member.kind === "method" &&
      member.value.type === AST_NODE_TYPES.FunctionExpression;
    const isFunctionProperty =
      member.type === AST_NODE_TYPES.PropertyDefinition && isFunctionValue(member.value);
    if (!isMethod && !isFunctionProperty) {
      return [];
    }
    const name = keyName(member.key, member.computed);
    // Both kinds above hold a function value; the check narrows it again for the compiler.
    return name === undefined || !isFunctionValue(member.value)
      ? []
      : [{ name, className, node: member, fn: member.value }];
  });
}

/** The helpers a top-level statement declares. */
function declaredHelpers(statement: TSESTree.Node): HelperDeclaration[] {
  if (statement.type === AST_NODE_TYPES.FunctionDeclaration && statement.id !== null) {
    return [{ name: statement.id.name, className: null, node: statement, fn: statement }];
  }
  if (statement.type === AST_NODE_TYPES.VariableDeclaration) {
    return statement.declarations.flatMap((declarator) =>
      declarator.id.type === AST_NODE_TYPES.Identifier && isFunctionValue(declarator.init)
        ? [{ name: declarator.id.name, className: null, node: declarator, fn: declarator.init }]
        : [],
    );
  }
  if (statement.type === AST_NODE_TYPES.ClassDeclaration && statement.id !== null) {
    return membersOf(statement, statement.id.name);
  }
  return [];
}

/**
 * The module-level functions of a file and the function members of its
 * module-level classes, such as Page Objects (03-linter.md §11.4).
 *
 * @param program - The AST of the file.
 * @returns The helpers, in source order.
 */
export function helpersOf(program: TSESTree.Program): HelperDeclaration[] {
  return program.body.flatMap((statement) =>
    declaredHelpers(
      (statement.type === AST_NODE_TYPES.ExportNamedDeclaration ||
        statement.type === AST_NODE_TYPES.ExportDefaultDeclaration) &&
        statement.declaration !== null
        ? statement.declaration
        : statement,
    ),
  );
}

/**
 * The fixtures a call declares: the keys of the object literal of
 * `X.extend({ … })`, on any object (03-linter.md §11.4).
 *
 * @param call - Any call.
 * @returns The fixtures, empty for any other call.
 */
export function fixturesOf(call: TSESTree.CallExpression): IndexedFixture[] {
  const { callee } = call;
  const [fixtures] = call.arguments;
  if (
    callee.type !== AST_NODE_TYPES.MemberExpression ||
    callee.computed ||
    callee.property.type !== AST_NODE_TYPES.Identifier ||
    callee.property.name !== "extend" ||
    fixtures?.type !== AST_NODE_TYPES.ObjectExpression
  ) {
    return [];
  }
  return fixtures.properties.flatMap((property) => {
    if (property.type !== AST_NODE_TYPES.Property) {
      return [];
    }
    const name = keyName(property.key, property.computed);
    return name === undefined ? [] : [{ name, location: positionOf(property.key.loc.start) }];
  });
}
