import { realpath } from "node:fs/promises";
import * as path from "node:path";
import { toPosixRelative } from "@atium/core";
import atium from "@atium/eslint-plugin";
import { extractFileIndex } from "@atium/suite-index";
import type { FileIndex } from "@atium/suite-index";
import { parse, simpleTraverse } from "@typescript-eslint/typescript-estree";
import type { TSESTree } from "@typescript-eslint/typescript-estree";
import { ESLint } from "eslint";
import type { Linter, Rule, SourceCode } from "eslint";
import { LINT } from "../messages.js";
import { UsageError } from "../usage-error.js";
import type { LintedFile } from "./findings.js";
import { OWN_RULE_PREFIX } from "./rule-catalog.js";
import type { RuleCatalog } from "./rule-catalog.js";

/** Name of the internal rule that indexes each file, and of its plugin. */
const INDEXER = { plugin: "atium-internal", rule: "index-file" } as const;

/** `messageTemplate` of the errors ESLint throws when a path has no file to analyze. */
const NO_FILES_TEMPLATES: readonly unknown[] = ["file-not-found", "all-matched-files-ignored"];

/** What to analyze. */
export interface EslintRunOptions {
  /** Working directory, absolute. */
  readonly cwd: string;
  /** Files, directories or globs inside `cwd`. */
  readonly paths: readonly string[];
  /** Paths or globs to leave out. */
  readonly exclude: readonly string[];
  /** The rules to run; the others of the project's config are skipped. */
  readonly catalog: RuleCatalog;
}

/** What ESLint found. */
export interface EslintRun {
  /** Every file analyzed, with or without problems. */
  readonly files: readonly LintedFile[];
  /**
   * The files left out because a symlink takes them outside the working
   * directory: their code must not reach a report.
   */
  readonly outside: readonly string[];
  /** Whether the project has an ESLint config; without one, `recommended` was used. */
  readonly hasProjectConfig: boolean;
  /** Whether a rule of Atium was on for some file, or no file could be parsed to know. */
  readonly hasOwnRules: boolean;
}

/**
 * Runs the rules of Atium with the ESLint config of the project or, without
 * one, with the `recommended` preset (03-linter.md §11.10).
 *
 * @param options - What to analyze.
 * @returns What ESLint found.
 * @throws {@link UsageError} if a path has no file to analyze or the ESLint
 * config is invalid.
 * @throws `AtiumError` `CONFIG_INVALID` if `settings.atium` is invalid.
 * @throws Any other error, such as that of a rule, which is internal.
 */
export async function runEslint(options: EslintRunOptions): Promise<EslintRun> {
  const { cwd, paths, exclude, catalog } = options;
  const indexes = new Map<string, FileIndex | undefined>();
  const ruleIds = new Set<string>();
  const hasProjectConfig = (await new ESLint({ cwd }).findConfigFile()) !== undefined;
  const eslint = new ESLint({
    cwd,
    ignorePatterns: [...exclude],
    ...(hasProjectConfig ? {} : { overrideConfigFile: true }),
    overrideConfig: [
      ...(hasProjectConfig ? [] : atium.configs.recommended),
      indexerConfig(indexes),
    ],
    ruleFilter: ({ ruleId }) => {
      ruleIds.add(ruleId);
      return catalog.byEslintName.has(ruleId) || ruleId === `${INDEXER.plugin}/${INDEXER.rule}`;
    },
  });
  if (hasProjectConfig) {
    await loadProjectConfig(eslint, cwd);
  }
  const results = await eslint.lintFiles([...paths]).catch((error: unknown) => {
    throw toUserError(error);
  });
  const root = await realpath(cwd);
  const files: LintedFile[] = [];
  const outside: string[] = [];
  for (const result of results) {
    // ESLint follows symlinks, and its paths are those of the links.
    const isInside = isInsideRoot(root, await realpath(result.filePath));
    const linted = toLintedFile(cwd, result, indexes.get(result.filePath));
    if (isInside) {
      files.push(linted);
    } else {
      outside.push(linted.file);
    }
  }
  return {
    files,
    outside,
    hasProjectConfig,
    hasOwnRules:
      indexes.size === 0 || [...ruleIds].some((ruleId) => ruleId.startsWith(OWN_RULE_PREFIX)),
  };
}

/** Adds to every file a rule that indexes it, while ESLint has its AST. */
function indexerConfig(indexes: Map<string, FileIndex | undefined>): Linter.Config {
  const rule: Rule.RuleModule = {
    create: ({ filename, sourceCode }) => ({
      "Program:exit": () => {
        // Only its titles and ranges are used, which these settings do not change.
        const settings = { assertFunctionNames: [], i18n: false };
        const program = typescriptProgram(filename, sourceCode);
        const index = program && extractFileIndex(program, sourceCode.text, settings);
        indexes.set(filename, index);
      },
    }),
  };
  return {
    plugins: { [INDEXER.plugin]: { rules: { [INDEXER.rule]: rule } } },
    rules: { [`${INDEXER.plugin}/${INDEXER.rule}`]: "error" },
  };
}

/**
 * The AST of a file as the index needs it: that of ESLint if the parser of
 * typescript-eslint made it. Other parsers, such as the default one of ESLint,
 * leave out fields the index reads, so the file is parsed again.
 */
function typescriptProgram(file: string, sourceCode: SourceCode): TSESTree.Program | undefined {
  if ("esTreeNodeToTSNodeMap" in sourceCode.parserServices) {
    // ESLint types as ESTree whatever its parser returns.
    return sourceCode.ast as unknown as TSESTree.Program;
  }
  try {
    const program = parse(sourceCode.text, { filePath: file, loc: true, range: true });
    // The index needs the `parent` of every node, which the last argument sets.
    simpleTraverse(program, { enter: () => undefined }, true);
    return program;
  } catch {
    // Only the project's parser reads this file, such as a `.vue`: its findings
    // are kept, without the titles of their test.
    return undefined;
  }
}

/** Loads the config before any file, so every error here is of the config. */
async function loadProjectConfig(eslint: ESLint, cwd: string): Promise<void> {
  try {
    await eslint.calculateConfigForFile(path.join(cwd, "any.js"));
  } catch (error) {
    throw invalidConfig(error);
  }
}

/** The error to show for one of `lintFiles`: the same one unless the user must fix it. */
function toUserError(error: unknown): unknown {
  if (!(error instanceof Error)) {
    return error;
  }
  if ("messageTemplate" in error && NO_FILES_TEMPLATES.includes(error.messageTemplate)) {
    return new UsageError(LINT.noFiles(error.message), LINT.noFilesHint, { cause: error });
  }
  // ESLint validates the config of each file when it reaches it. It throws a
  // `ConfigError`, or an error that starts with the wrong key, as in `Key "rules": …`.
  const isConfigError = error.name === "ConfigError" || error.message.startsWith('Key "');
  return isConfigError ? invalidConfig(error) : error;
}

function invalidConfig(cause: unknown): UsageError {
  const reason = cause instanceof Error ? cause.message : String(cause);
  return new UsageError(LINT.invalidEslintConfig(reason), LINT.invalidEslintConfigHint, { cause });
}

/** Whether a real path is inside another one. */
function isInsideRoot(root: string, file: string): boolean {
  const relative = path.relative(root, file);
  return !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function toLintedFile(
  cwd: string,
  { filePath, source = "", messages, suppressedMessages }: ESLint.LintResult,
  index: FileIndex | undefined,
): LintedFile {
  return { file: toPosixRelative(cwd, filePath), source, messages, suppressedMessages, index };
}
