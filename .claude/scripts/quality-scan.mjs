#!/usr/bin/env node
// Runs jscpd, knip and the sonarjs/complexity rules of ESLint and prints the
// findings that touch a set of files (ADR-0028). It replaces the
// `duplication-auditor` subagent: running the tools and filtering their output
// is mechanical. Telling duplicated knowledge from accidental similarity
// (docs/engineering/02-code-design.md, "Simplicidad") is judgement, so
// `code-reviewer` does it with this report as input.
//
// Usage: node .claude/scripts/quality-scan.mjs [--base <ref>]
//
// With --base, the scope is the files changed against that ref
// (`git diff --name-only <ref>...HEAD`); without it, everything under packages/.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

/** ESLint rules reported as smells (the rest of lint is `pnpm lint`'s job). */
export const SMELL_RULE = /^(sonarjs\/|complexity$|max-lines$|max-lines-per-function$|max-params$)/;
/** Lines of output, at most. */
export const MAX_LINES = 50;

/**
 * Builds a predicate for "is this file in scope".
 *
 * @param {string[] | undefined} files Repo-relative paths, or `undefined` for all of packages/.
 * @returns {(file: string) => boolean}
 */
export function inScope(files) {
  if (!files) return (file) => file.startsWith("packages/");
  const set = new Set(files);
  return (file) => set.has(file);
}

/**
 * Duplicated blocks of a jscpd JSON report that touch the scope.
 *
 * @param {any} report Parsed `jscpd-report.json`.
 * @param {(file: string) => boolean} scoped
 * @returns {string[]} `a:start-end ↔ b:start-end (<n> lines)`.
 */
export function duplicates(report, scoped) {
  return (report?.duplicates ?? [])
    .map((d) => ({ ...d, a: jscpdPath(d.firstFile?.name), b: jscpdPath(d.secondFile?.name) }))
    .filter((d) => scoped(d.a) || scoped(d.b))
    .map(
      (d) =>
        `${d.a}:${d.firstFile.start}-${d.firstFile.end} ↔ ` +
        `${d.b}:${d.secondFile.start}-${d.secondFile.end} (${d.lines} lines)`,
    );
}

/**
 * Makes a jscpd path repo-relative. `pnpm dupes` runs `jscpd packages`, which
 * names files relative to packages/ (`core/src/a.ts`).
 *
 * @param {string | undefined} name Path as jscpd reports it.
 * @returns {string} Repo-relative path.
 */
export function jscpdPath(name) {
  if (!name) return "";
  const posix = name.replaceAll("\\", "/");
  return posix.startsWith("packages/") ? posix : `packages/${posix}`;
}

/**
 * Unused files, exports, types and dependencies of a knip JSON report that touch the scope.
 *
 * Knip's JSON lists one entry per file with one array per issue type; each
 * item has a `name` and, for symbols, a `line`.
 *
 * @param {any} report Parsed knip JSON.
 * @param {(file: string) => boolean} scoped
 * @returns {string[]} `file[:line] — <type> — <name>`.
 */
export function unused(report, scoped) {
  const out = (report?.files ?? []).filter((f) => scoped(f)).map((f) => `${f} — file`);
  for (const issue of report?.issues ?? []) {
    if (!scoped(issue.file) && !issue.file?.endsWith("package.json")) continue;
    for (const [type, items] of Object.entries(issue)) {
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        if (typeof item?.name !== "string") continue;
        out.push(`${issue.file}${item.line ? `:${item.line}` : ""} — ${type} — ${item.name}`);
      }
    }
  }
  return out;
}

/**
 * Smell messages of an ESLint JSON report that touch the scope.
 *
 * @param {any[]} results Parsed `eslint --format json` output.
 * @param {string} root Repo root, to make paths relative.
 * @param {(file: string) => boolean} scoped
 * @returns {string[]} `file:line — rule — message`.
 */
export function smells(results, root, scoped) {
  const out = [];
  for (const result of results ?? []) {
    const file = relative(root, result.filePath).replaceAll("\\", "/");
    if (!scoped(file)) continue;
    for (const m of result.messages ?? []) {
      if (m.ruleId && SMELL_RULE.test(m.ruleId))
        out.push(`${file}:${m.line} — ${m.ruleId} — ${m.message}`);
    }
  }
  return out;
}

/**
 * Formats the three sections, capped at {@link MAX_LINES} lines.
 *
 * @param {{ dupes: string[], unused: string[], smells: string[], errors: string[] }} found
 * @returns {string} The report, or `OK` when nothing was found.
 */
export function formatScan({ dupes, unused: unusedItems, smells: smellItems, errors }) {
  if (dupes.length + unusedItems.length + smellItems.length + errors.length === 0) return "OK";
  const section = (title, items) =>
    items.length ? [`## ${title}`, ...items.map((i) => `- ${i}`)] : [];
  const lines = [
    ...section(
      "Duplication (classify each block: duplicated knowledge or accidental similarity)",
      dupes,
    ),
    ...section("Unused", unusedItems),
    ...section("Smells", smellItems),
    ...section("Tools that could not run", errors),
  ];
  if (lines.length <= MAX_LINES) return lines.join("\n");
  return [...lines.slice(0, MAX_LINES), `… (+${lines.length - MAX_LINES} more lines)`].join("\n");
}

function jsonFrom(text) {
  const start = text.search(/[[{]/);
  return JSON.parse(text.slice(start));
}

function pnpm(args, root) {
  return spawnSync("pnpm", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

function main(argv) {
  let base;
  if (argv.length === 2 && argv[0] === "--base") base = argv[1];
  else if (argv.length !== 0) {
    console.error("Usage: node .claude/scripts/quality-scan.mjs [--base <ref>]");
    return 2;
  }
  const root = spawnSync("git", ["rev-parse", "--show-toplevel"], {
    encoding: "utf8",
  }).stdout.trim();
  let files;
  if (base) {
    const diff = spawnSync("git", ["diff", "--name-only", `${base}...HEAD`], {
      cwd: root,
      encoding: "utf8",
    });
    if (diff.status !== 0) {
      console.error(diff.stderr);
      return 2;
    }
    files = diff.stdout.split("\n").filter(Boolean);
  }
  const scoped = inScope(files);
  const errors = [];
  const found = { dupes: [], unused: [], smells: [], errors };

  pnpm(["--silent", "dupes"], root); // exits non-zero over the threshold; the report is what matters
  const jscpdReport = join(root, "reports/jscpd/jscpd-report.json");
  if (existsSync(jscpdReport))
    found.dupes = duplicates(JSON.parse(readFileSync(jscpdReport, "utf8")), scoped);
  else errors.push("jscpd: reports/jscpd/jscpd-report.json was not written");

  const knip = pnpm(["--silent", "unused", "--reporter", "json"], root);
  try {
    found.unused = unused(jsonFrom(knip.stdout), scoped);
  } catch {
    errors.push(`knip: ${(knip.stderr || knip.stdout).trim().split("\n")[0]}`);
  }

  const build = pnpm(["--silent", "build"], root);
  if (build.status !== 0) errors.push("build failed, so ESLint was skipped: run /verify");
  else {
    const targets = files
      ? files.filter((f) => /\.(ts|tsx|js|mjs|cjs)$/.test(f) && scoped(f))
      : ["packages"];
    if (targets.length > 0) {
      const eslint = pnpm(
        ["exec", "eslint", "--format", "json", "--no-warn-ignored", ...targets],
        root,
      );
      try {
        found.smells = smells(jsonFrom(eslint.stdout), root, scoped);
      } catch {
        errors.push(`eslint: ${(eslint.stderr || eslint.stdout).trim().split("\n")[0]}`);
      }
    }
  }

  console.log(formatScan(found));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
