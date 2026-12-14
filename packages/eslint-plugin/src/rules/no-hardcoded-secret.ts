import { createRedactor, RedactConfigSchema } from "@atium/core/pure";
import { AST_NODE_TYPES } from "@typescript-eslint/types";
import type { TSESTree } from "@typescript-eslint/utils";
import { createRule } from "../create-rule.js";
import type { AtiumCatalogDocs } from "../create-rule.js";
import {
  PLACEHOLDER_SECRET_WORDS,
  SECRET_MIN_ENTROPY,
  SECRET_NAME_FRAGMENTS,
  SECRET_PATTERN_IDS,
} from "../defaults.js";
import { calleeName, isTransparentWrapper, literalText, propertyName } from "../syntax/ast.js";
import { shannonEntropy } from "./entropy.js";

/** Code of the rule that reports secrets written in tests (03-linter.md §11.3, E2E012). */
export const RULE_HARDCODED_SECRET = "E2E012";

/** How each pattern is named in the message. */
const PATTERN_LABELS = {
  jwt: "JWT",
  "aws-key": "AWS access key ID",
  "gcp-key": "Google Cloud API key",
  "azure-key": "Azure storage key",
} as const satisfies Record<(typeof SECRET_PATTERN_IDS)[number], string>;

// One redactor per pattern, so a match tells which pattern it was.
const PATTERNS = SECRET_PATTERN_IDS.map((id) => ({
  label: PATTERN_LABELS[id],
  redact: createRedactor(RedactConfigSchema.parse({ patterns: [id] })).redact,
}));

// Header redaction compares names by fragment as §28.1 says: a sensitive name
// gets the marker instead of the "" it was given.
const { redactHeaders } = createRedactor(
  RedactConfigSchema.parse({ headers: SECRET_NAME_FRAGMENTS, bodyFields: [], patterns: [] }),
);

function isSecretName(name: string): boolean {
  return redactHeaders({ [name]: "" })[name] !== "";
}

function isPlaceholder(text: string): boolean {
  const lower = text.toLowerCase();
  return PLACEHOLDER_SECRET_WORDS.some((word) => lower.includes(word));
}

function patternOf(text: string): string | undefined {
  return PATTERNS.find(({ redact }) => redact(text) !== text)?.label;
}

function looksLikeSecret(text: string): boolean {
  return patternOf(text) !== undefined || shannonEntropy(text) >= SECRET_MIN_ENTROPY;
}

/** Name of an identifier target, such as `token` in `const token` or `token = …`. */
function identifierName(target: TSESTree.Node): string | undefined {
  return target.type === AST_NODE_TYPES.Identifier ? target.name : undefined;
}

/** Name of an assignment target: an identifier or the property of a member. */
function targetName(target: TSESTree.Node): string | undefined {
  return target.type === AST_NODE_TYPES.MemberExpression
    ? propertyName(target)
    : identifierName(target);
}

/** Name of the key of a property whose value is `value`: an identifier, a private name or a string. */
function keyName(
  property: TSESTree.Property | TSESTree.PropertyDefinition,
  value: TSESTree.Node,
): string | undefined {
  const { key } = property;
  // A string key is a literal too, but it names its value, not itself.
  if (key === value || (property.type === AST_NODE_TYPES.Property && property.shorthand)) {
    return undefined;
  }
  if (!property.computed && key.type === AST_NODE_TYPES.PrivateIdentifier) {
    return key.name;
  }
  return property.computed ? literalText(key) : (identifierName(key) ?? literalText(key));
}

/**
 * The name a value is given in a call: the previous argument when it is a
 * string, unless that string looks like a secret itself, so the message never
 * copies it; else the called function.
 */
function argumentName(call: TSESTree.CallExpression, value: TSESTree.Node): string | undefined {
  const index = call.arguments.findIndex((argument) => argument === value);
  if (index < 0) {
    return undefined;
  }
  const previous = call.arguments[index - 1];
  const previousText = previous === undefined ? undefined : literalText(previous);
  if (previousText === undefined) {
    return calleeName(call);
  }
  return looksLikeSecret(previousText) ? undefined : previousText;
}

/**
 * The name a value is assigned to (03-linter.md §11.3.1, E2E012). A literal
 * can only be the value side of a declarator, an assignment or a default, never
 * its target, so those need no check of which side it is.
 */
function nameInParent(parent: TSESTree.Node, value: TSESTree.Node): string | undefined {
  if (parent.type === AST_NODE_TYPES.VariableDeclarator) {
    return identifierName(parent.id);
  }
  if (parent.type === AST_NODE_TYPES.AssignmentExpression) {
    return targetName(parent.left);
  }
  if (parent.type === AST_NODE_TYPES.AssignmentPattern) {
    return identifierName(parent.left);
  }
  if (
    parent.type === AST_NODE_TYPES.Property ||
    parent.type === AST_NODE_TYPES.PropertyDefinition
  ) {
    return keyName(parent, value);
  }
  return parent.type === AST_NODE_TYPES.CallExpression ? argumentName(parent, value) : undefined;
}

/** The name a literal is assigned to, past TypeScript wrappers. */
function nameOf(literal: TSESTree.Node): string | undefined {
  let value = literal;
  while (value.parent !== undefined && isTransparentWrapper(value.parent)) {
    value = value.parent;
  }
  return value.parent === undefined ? undefined : nameInParent(value.parent, value);
}

/**
 * `atium/no-hardcoded-secret` (E2E012): reports a string that holds a JWT or a
 * cloud key, and a string with high entropy assigned to a secret-like name.
 * Neither the message nor its data contain the value (03-linter.md §11.3 and
 * §11.3.1).
 */
export const noHardcodedSecret = createRule<[], "secretValue" | "secretPattern", AtiumCatalogDocs>({
  name: "no-hardcoded-secret",
  meta: {
    type: "problem",
    docs: {
      description: "Disallow secrets written in test code",
      code: RULE_HARDCODED_SECRET,
      severity: "error",
      category: "maintainability",
      confidence: "medium",
      source: "rule",
      recommended: true,
    },
    schema: [],
    messages: {
      secretValue:
        "`{{name}}` holds a hardcoded value that looks like a secret. Read it from an environment variable or a secret store instead.",
      secretPattern:
        "Hardcoded {{pattern}} found. Read it from an environment variable or a secret store instead.",
    },
  },
  defaultOptions: [],
  create(context) {
    const check = (node: TSESTree.Literal | TSESTree.TemplateLiteral): void => {
      const text = literalText(node);
      if (text === undefined || isPlaceholder(text)) {
        return;
      }
      const pattern = patternOf(text);
      if (pattern !== undefined) {
        context.report({ node, messageId: "secretPattern", data: { pattern } });
        return;
      }
      if (shannonEntropy(text) < SECRET_MIN_ENTROPY) {
        return;
      }
      const name = nameOf(node);
      if (name !== undefined && isSecretName(name)) {
        context.report({ node, messageId: "secretValue", data: { name } });
      }
    };
    return { Literal: check, TemplateLiteral: check };
  },
});
