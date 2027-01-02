import { lintFingerprints, ruleDocsUrl } from "@atium/core";
import type { FindingFingerprint, LintFindingInput, Redactor, ReportFinding } from "@atium/core";
import type { FileIndex } from "@atium/suite-index";
import type { Linter } from "eslint";
import { LINT_ANALYZER, SECRET_RULE_CODE } from "../defaults.js";
import { OWN_RULE_PREFIX } from "./rule-catalog.js";
import type { CatalogRule, RuleCatalog } from "./rule-catalog.js";
import { touchesSecret } from "./snippets.js";
import type { LintNode, SecretLines } from "./snippets.js";
import { createSourceText, LINE_BREAK } from "./source-text.js";
import type { SourcePosition, SourceText } from "./source-text.js";

/** What ESLint found in a file. */
export interface LintedFile {
  /** POSIX path, relative to the working directory. */
  readonly file: string;
  /** Text of the file, as ESLint read it. */
  readonly source: string;
  /** The problems of every rule. */
  readonly messages: readonly Linter.LintMessage[];
  /** The problems silenced with `eslint-disable`. */
  readonly suppressedMessages: readonly Linter.LintMessage[];
  /** The index of the file, if it could be parsed. */
  readonly index: Pick<FileIndex, "tests" | "describes"> | undefined;
}

/** A message of a rule of the catalogue, with what its Finding needs. */
interface Draft {
  readonly message: Linter.LintMessage;
  readonly rule: CatalogRule;
  readonly source: SourceText;
  /** The parts of its fingerprint, with the code as written. */
  readonly input: LintFindingInput;
  readonly endLine: number;
}

/** The result of {@link toFindings}. */
export interface LintFindings {
  /** The Findings, all of them `new`. */
  readonly findings: readonly ReportFinding[];
  /** The node of each Finding, for its snippet. */
  readonly nodes: readonly LintNode[];
  /** The lines that no output may show. */
  readonly secrets: SecretLines;
}

/**
 * Turns the ESLint messages of Atium's rules, and of their external
 * equivalents, into Findings (03-linter.md §11.10); the other messages are
 * ignored. If a rule and its equivalent report the same position, only the
 * Finding of Atium's rule is kept.
 *
 * @param files - What ESLint found in each file.
 * @param catalog - The per-file rules.
 * @param redactor - Applied to the message and the suggestion. The fingerprint
 * uses the code as written.
 * @returns The Findings, with what their snippets need.
 */
export function toFindings(
  files: readonly LintedFile[],
  catalog: RuleCatalog,
  redactor: Redactor,
): LintFindings {
  const secrets = new Map(files.map((file) => [file.file, secretLinesOf(file, catalog)]));
  const drafts = files.flatMap((file) => draftsOf(file, catalog));
  const fingerprints = lintFingerprints(drafts.map(({ input }) => input));
  const nodes = drafts.flatMap((draft, index): LintNode[] => {
    const fingerprint = fingerprints[index];
    if (fingerprint === undefined) {
      return [];
    }
    const code = suggestedCode(draft, secrets.get(draft.input.file));
    const finding = {
      ...findingOf(draft, fingerprint, redactor),
      ...(code === undefined ? {} : { suggestion: { description: redactor.redact(code) } }),
    };
    return [{ finding, code: draft.input.nodeCode, endLine: draft.endLine }];
  });
  return { findings: nodes.map(({ finding }) => finding), nodes, secrets };
}

function secretLinesOf(file: LintedFile, { byEslintName }: RuleCatalog): ReadonlySet<number> {
  const lines = new Set<number>();
  for (const { ruleId, line, endLine = line } of [...file.messages, ...file.suppressedMessages]) {
    if (ruleId !== null && byEslintName.get(ruleId)?.code === SECRET_RULE_CODE) {
      for (let current = line; current <= endLine; current += 1) {
        lines.add(current);
      }
    }
  }
  return lines;
}

function draftsOf(file: LintedFile, { byEslintName }: RuleCatalog): Draft[] {
  const source = createSourceText(file.source);
  const ownPositions = new Set<string>();
  const drafts = file.messages.flatMap((message) => {
    const { ruleId, line, column, endLine = line, endColumn = column } = message;
    const rule = ruleId === null ? undefined : byEslintName.get(ruleId);
    if (rule === undefined) {
      return [];
    }
    const isOwn = ruleId?.startsWith(OWN_RULE_PREFIX) === true;
    const position = `${rule.code}:${String(line)}:${String(column)}`;
    if (isOwn) {
      ownPositions.add(position);
    }
    const input = {
      ruleId: rule.code,
      file: file.file,
      titlePath: titlePathAt({ line, column }, file.index),
      nodeCode: source.between({ line, column }, { line: endLine, column: endColumn }),
      line,
      column,
    };
    return [{ message, rule, source, input, endLine, isOwn, position }];
  });
  return drafts.filter(({ isOwn, position }) => isOwn || !ownPositions.has(position));
}

/** Titles of the innermost test at a position; outside every test, of the innermost describe. */
function titlePathAt(position: SourcePosition, index: LintedFile["index"]): readonly string[] {
  const contains = ({ range }: { range: FileIndex["describes"][number]["range"] }): boolean =>
    !isBefore(position, range.start) && isBefore(position, range.end);
  // Both are in source order, so the last one that contains it is the innermost.
  const container = index?.tests.findLast(contains) ?? index?.describes.findLast(contains);
  return container?.titlePath ?? [];
}

/** Whether `a` is before `b`. */
function isBefore(a: SourcePosition, b: SourcePosition): boolean {
  return a.line < b.line || (a.line === b.line && a.column < b.column);
}

function findingOf(
  { message, rule, input }: Draft,
  fingerprint: FindingFingerprint,
  redactor: Redactor,
): ReportFinding {
  const { code, severity, category, confidence, source } = rule;
  return {
    fingerprint,
    analyzer: LINT_ANALYZER,
    ruleId: code,
    severity,
    category,
    source,
    confidence,
    message: redactor.redact(message.message),
    location: { file: input.file, line: input.line, column: input.column },
    docsUrl: ruleDocsUrl(code),
    baselineState: "new",
  };
}

/**
 * The lines that the first suggestion of ESLint, or else the autofix, leaves,
 * without their common indentation. `undefined` without either, if no text is
 * left or if they share a line with a secret.
 */
function suggestedCode(
  { message, source }: Draft,
  secrets: ReadonlySet<number> | undefined,
): string | undefined {
  const fix = message.suggestions?.[0]?.fix ?? message.fix;
  if (
    fix === undefined ||
    touchesSecret(secrets, source.lineOf(fix.range[0]), source.lineOf(fix.range[1]))
  ) {
    return undefined;
  }
  const lines = source.replacedLines(fix.range, fix.text).trimEnd().split(LINE_BREAK);
  const indents = lines.filter((line) => line.trim() !== "").map((line) => line.search(/\S/u));
  const indent = Math.min(...indents);
  return lines.map((line) => line.slice(indent)).join("\n") || undefined;
}
