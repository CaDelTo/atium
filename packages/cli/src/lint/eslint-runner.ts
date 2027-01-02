import * as path from "node:path";
import { toPosixRelative } from "@atium/core";
import atium from "@atium/eslint-plugin";
import { extractFileIndex } from "@atium/suite-index";
import type { FileIndex } from "@atium/suite-index";
import { ESLint } from "eslint";
import type { Linter, Rule } from "eslint";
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
  /** The files with problems, silenced ones included. */
  readonly files: readonly LintedFile[];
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
  const indexes = new Map<string, FileIndex>();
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
  return {
    files: results.map((result) => toLintedFile(cwd, result, indexes.get(result.filePath))),
    hasProjectConfig,
    hasOwnRules:
      indexes.size === 0 || [...ruleIds].some((ruleId) => ruleId.startsWith(OWN_RULE_PREFIX)),
  };
}

/** Adds to every file a rule that indexes it from the AST ESLint already has. */
function indexerConfig(indexes: Map<string, FileIndex>): Linter.Config {
  const rule: Rule.RuleModule = {
    create: ({ filename, sourceCode }) => ({
      "Program:exit": () => {
        // The same AST, which ESLint types as ESTree and the index as TSESTree.
        const program = sourceCode.ast as unknown as Parameters<typeof extractFileIndex>[0];
        const settings = { assertFunctionNames: [], i18n: false };
        indexes.set(filename, extractFileIndex(program, sourceCode.text, settings));
      },
    }),
  };
  return {
    plugins: { [INDEXER.plugin]: { rules: { [INDEXER.rule]: rule } } },
    rules: { [`${INDEXER.plugin}/${INDEXER.rule}`]: "error" },
  };
}

/** Loads the config before any file, so every error here is of the config. */
async function loadProjectConfig(eslint: ESLint, cwd: string): Promise<void> {
  try {
    await eslint.calculateConfigForFile(path.join(cwd, "any.js"));
  } catch (error) {
    throw invalidConfig(error instanceof Error ? error.message : String(error));
  }
}

/** The error to show for one of `lintFiles`: the same one unless the user must fix it. */
function toUserError(error: unknown): unknown {
  if (!(error instanceof Error)) {
    return error;
  }
  if ("messageTemplate" in error && NO_FILES_TEMPLATES.includes(error.messageTemplate)) {
    return new UsageError(LINT.noFiles(error.message), LINT.noFilesHint);
  }
  // ESLint validates the config of each file when it reaches it, and only these
  // errors start with the key that is wrong, as in `Key "rules": …`.
  return error.message.startsWith('Key "') ? invalidConfig(error.message) : error;
}

function invalidConfig(reason: string): UsageError {
  return new UsageError(LINT.invalidEslintConfig(reason), LINT.invalidEslintConfigHint);
}

function toLintedFile(
  cwd: string,
  { filePath, source = "", messages, suppressedMessages }: ESLint.LintResult,
  index: FileIndex | undefined,
): LintedFile {
  return { file: toPosixRelative(cwd, filePath), source, messages, suppressedMessages, index };
}
