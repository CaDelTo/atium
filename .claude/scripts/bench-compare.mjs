#!/usr/bin/env node
// Runs the benchmarks of the affected packages on a base ref and on the
// working tree, and prints the comparison (ADR-0028). It replaces the
// `perf-benchmarker` subagent: running benchmarks and computing percentages is
// mechanical and more reliable as code. Checking the results against the
// budgets of docs/design/01-requirements.md (section 7) and
// docs/engineering/05-performance.md stays with the agent that reads them.
//
// Usage: node .claude/scripts/bench-compare.mjs [--base <ref>] [<package-dir> ...]
//
// Without package dirs, it benchmarks the packages that have a bench/ folder
// and changed files against the base (default origin/main). The base is
// exported with `git archive` into a temporary folder outside the repo, so it
// creates no worktree and touches no branch. Each benchmark runs once.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** A benchmark that gets slower than this, in percent, is a regression. */
export const REGRESSION_PERCENT = 20;
/** Relative margin of error, in percent, above which a result is unreliable. */
export const UNRELIABLE_RME = 10;

/**
 * Package dirs (`packages/<name>` or `packages/<group>/<name>`) of the files given.
 *
 * @param {string[]} files Repo-relative paths.
 * @returns {string[]} Sorted, unique package dirs.
 */
export function packageDirsOf(files) {
  const dirs = new Set();
  for (const file of files) {
    const parts = file.split("/");
    if (parts[0] !== "packages" || parts.length < 3) continue;
    const nested =
      ["adapters", "analyzers", "storage", "reporters"].includes(parts[1]) && parts.length >= 4;
    dirs.add(parts.slice(0, nested ? 3 : 2).join("/"));
  }
  return [...dirs].sort();
}

function normalizeLabel(label) {
  const posix = label.replaceAll("\\", "/");
  const at = posix.indexOf("packages/");
  return at === -1 ? label : posix.slice(at);
}

/**
 * Collects every benchmark of a Vitest JSON report, whatever its nesting.
 *
 * A benchmark is an object with a `name` and a mean latency (`latency.mean`
 * or `mean`, in ms). Its key joins the labels of the objects that contain it
 * (`fullName`, `filepath` or `name`), with absolute paths cut at `packages/`
 * so keys match between the base folder and the working tree.
 *
 * @param {unknown} report Parsed JSON.
 * @returns {Map<string, { mean: number, rme: number | undefined }>} Benchmarks by key.
 */
export function collectBenchmarks(report) {
  const found = new Map();
  const visit = (node, trail) => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item, trail);
      return;
    }
    if (node === null || typeof node !== "object") return;
    const mean = node.latency?.mean ?? node.mean;
    if (typeof node.name === "string" && typeof mean === "number") {
      const rme = node.latency?.rme ?? node.rme;
      found.set([...trail, node.name].join(" > "), {
        mean,
        rme: typeof rme === "number" ? rme : undefined,
      });
      return;
    }
    const label = [node.fullName, node.filepath, node.name].find((v) => typeof v === "string");
    const next = label ? [...trail, normalizeLabel(label)] : trail;
    for (const value of Object.values(node)) visit(value, next);
  };
  visit(report, []);
  return found;
}

/**
 * Compares the benchmarks of the base and the working tree.
 *
 * @param {Map<string, { mean: number, rme: number | undefined }>} base
 * @param {Map<string, { mean: number, rme: number | undefined }>} current
 * @returns {{ key: string, base?: number, current: number, change?: number, status: string, unreliable: boolean }[]}
 *   One row per benchmark of the working tree. `status` is `OK`, `REGRESSION` or `NEW`.
 */
export function compare(base, current) {
  return [...current].map(([key, now]) => {
    const before = base.get(key);
    const unreliable = [now.rme, before?.rme].some((rme) => (rme ?? 0) > UNRELIABLE_RME);
    if (!before) return { key, current: now.mean, status: "NEW", unreliable };
    const change = ((now.mean - before.mean) / before.mean) * 100;
    return {
      key,
      base: before.mean,
      current: now.mean,
      change,
      status: change > REGRESSION_PERCENT ? "REGRESSION" : "OK",
      unreliable,
    };
  });
}

/**
 * Formats the comparison as a Markdown table, headed by the overall status.
 *
 * @param {ReturnType<typeof compare>} rows
 * @returns {string} The report.
 */
export function formatComparison(rows) {
  const overall = rows.some((r) => r.status === "REGRESSION") ? "REGRESSION" : "OK";
  const ms = (v) => (v === undefined ? "—" : v.toFixed(4));
  const lines = rows.map(
    (r) =>
      `| ${r.key} | ${ms(r.base)} | ${ms(r.current)} | ${
        r.change === undefined ? "—" : `${r.change >= 0 ? "+" : ""}${r.change.toFixed(1)}%`
      } | ${r.status}${r.unreliable ? ` (rme > ${UNRELIABLE_RME}%)` : ""} |`,
  );
  return [
    `${overall} (regression: more than ${REGRESSION_PERCENT}% slower than the base)`,
    "",
    "| benchmark | base (ms) | current (ms) | change | status |",
    "|---|---|---|---|---|",
    ...lines,
  ].join("\n");
}

function run(cmd, args, cwd) {
  const result = spawnSync(cmd, args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) {
    throw new Error(
      `${cmd} ${args.join(" ")} failed in ${cwd}:\n${result.stderr || result.stdout}`,
    );
  }
  return result.stdout;
}

function packageName(dir) {
  return JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).name;
}

function bench(root, dir, outFile) {
  run(
    "pnpm",
    [
      "--filter",
      packageName(join(root, dir)),
      "bench",
      "--reporter=json",
      `--outputFile=${outFile}`,
    ],
    root,
  );
  return collectBenchmarks(JSON.parse(readFileSync(outFile, "utf8")));
}

function main(argv) {
  let base = "origin/main";
  const dirs = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--base" && argv[i + 1]) base = argv[++i];
    else if (argv[i].startsWith("-")) {
      console.error(
        "Usage: node .claude/scripts/bench-compare.mjs [--base <ref>] [<package-dir> ...]",
      );
      return 2;
    } else dirs.push(argv[i].replace(/\/$/, ""));
  }
  const root = run("git", ["rev-parse", "--show-toplevel"], process.cwd()).trim();
  const changed = run("git", ["diff", "--name-only", `${base}...HEAD`], root)
    .split("\n")
    .filter(Boolean);
  const targets = (dirs.length > 0 ? dirs : packageDirsOf(changed)).filter((d) =>
    existsSync(join(root, d, "bench")),
  );
  if (targets.length === 0) {
    console.log("OK (no changed package has a bench/ folder)");
    return 0;
  }
  const tmp = mkdtempSync(join(tmpdir(), "atium-bench-"));
  try {
    const baseRoot = join(tmp, "base");
    mkdirSync(baseRoot);
    run("sh", ["-c", 'git archive "$1" | tar -x -C "$2"', "sh", base, baseRoot], root);
    run("pnpm", ["install", "--frozen-lockfile", "--prefer-offline"], baseRoot);
    const rows = targets.flatMap((dir, i) => {
      const current = bench(root, dir, join(tmp, `current-${i}.json`));
      const before = existsSync(join(baseRoot, dir, "bench"))
        ? bench(baseRoot, dir, join(tmp, `base-${i}.json`))
        : new Map();
      return compare(before, current);
    });
    console.log(formatComparison(rows));
    return rows.some((r) => r.status === "REGRESSION") ? 1 : 0;
  } catch (error) {
    console.error(error.message);
    return 2;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
