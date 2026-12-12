#!/usr/bin/env node
// Runs the steps of `pnpm verify` and prints a compact summary grouped by tool
// (ADR-0028). It replaces the `verifier` subagent: running a command and
// trimming its output is mechanical, so it runs as code instead of a nested
// model loop.
//
// Usage: node .claude/scripts/verify-summary.mjs [--filter <package>]
//
// Unlike `pnpm verify`, every step runs even after one fails, so one round
// shows every problem. With --filter, typecheck and tests run only for that
// package; format and lint still run on the whole repo (they are not per
// package). Exit code: 0 if every step passed, 1 otherwise.

import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/** Lines kept per failing step before truncating. */
export const MAX_LINES_PER_STEP = 25;

/**
 * Steps to run, in the same order as `pnpm verify` (package.json).
 *
 * @param {string | undefined} filter Package name for `pnpm --filter`, if any.
 * @returns {{ tool: string, args: string[] }[]} `pnpm` arguments per tool.
 */
export function stepsFor(filter) {
  if (filter) {
    return [
      { tool: "format", args: ["format:check"] },
      { tool: "lint", args: ["lint"] },
      { tool: "typecheck", args: ["--filter", filter, "typecheck"] },
      { tool: "test", args: ["--filter", filter, "test"] },
    ];
  }
  return [
    { tool: "format", args: ["format:check"] },
    { tool: "lint", args: ["lint"] },
    { tool: "typecheck", args: ["typecheck"] },
    { tool: "deps", args: ["deps:check"] },
    { tool: "unused", args: ["unused"] },
    { tool: "dupes", args: ["dupes"] },
    { tool: "test", args: ["test"] },
    { tool: "test:claude", args: ["test:claude"] },
  ];
}

// Tools whose whole output is the finding list (no surrounding noise).
const RAW_TOOLS = new Set(["deps", "unused", "dupes"]);

const SIGNAL = [
  /\berror\b/i,
  /\bFAIL\b/,
  /[×✗✖]/,
  /^\[warn\]/,
  /AssertionError/,
  /\b(expected|received)\b/i,
  /\S+\.(?:ts|tsx|js|mjs|cjs|json):\d+/,
];

const NOISE = [/cache (hit|miss)/i, /^\s*>\s/, /^• /, /Tasks:|Cached:|Time:/, /^\s*$/];

/**
 * Removes ANSI colour codes.
 *
 * @param {string} text Raw tool output.
 * @returns {string} The text without escape sequences.
 */
export function stripAnsi(text) {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b\[[0-9;]*[A-Za-z]/g, "");
}

/**
 * Keeps the lines of a failing step that point at a problem.
 *
 * @param {string} tool Tool name from {@link stepsFor}.
 * @param {string} output Combined stdout and stderr of the step.
 * @returns {string[]} At most {@link MAX_LINES_PER_STEP} lines, plus a
 *   truncation note when more were found.
 */
export function summarize(tool, output) {
  const lines = stripAnsi(output)
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => !NOISE.some((re) => re.test(line)));
  let kept = RAW_TOOLS.has(tool) ? lines : lines.filter((l) => SIGNAL.some((re) => re.test(l)));
  if (kept.length === 0) kept = lines.slice(-15);
  const unique = [...new Set(kept)];
  if (unique.length <= MAX_LINES_PER_STEP) return unique;
  return [
    ...unique.slice(0, MAX_LINES_PER_STEP),
    `… (+${unique.length - MAX_LINES_PER_STEP} more lines)`,
  ];
}

/**
 * Formats the report.
 *
 * @param {{ tool: string, ok: boolean, lines: string[] }[]} results One entry per step.
 * @returns {string} `PASS`, or `FAIL (<n> steps)` followed by one section per failing step.
 */
export function formatReport(results) {
  const failed = results.filter((r) => !r.ok);
  if (failed.length === 0) return `PASS (${results.map((r) => r.tool).join(", ")})`;
  const sections = failed.map((r) => [`## ${r.tool}`, ...r.lines].join("\n"));
  const passed = results.filter((r) => r.ok).map((r) => r.tool);
  return [
    `FAIL (${failed.length} of ${results.length} steps)`,
    passed.length > 0 ? `Passed: ${passed.join(", ")}` : "",
    ...sections,
  ]
    .filter(Boolean)
    .join("\n\n");
}

function main(argv) {
  let filter;
  if (argv.length === 2 && argv[0] === "--filter") filter = argv[1];
  else if (argv.length !== 0) {
    console.error("Usage: node .claude/scripts/verify-summary.mjs [--filter <package>]");
    return 2;
  }
  const results = stepsFor(filter).map(({ tool, args }) => {
    const run = spawnSync("pnpm", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    const ok = run.status === 0;
    const output = `${run.stdout ?? ""}\n${run.stderr ?? ""}${run.error ? `\n${run.error.message}` : ""}`;
    return { tool, ok, lines: ok ? [] : summarize(tool, output) };
  });
  console.log(formatReport(results));
  return results.every((r) => r.ok) ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
