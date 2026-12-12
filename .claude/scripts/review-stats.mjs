#!/usr/bin/env node
// Aggregates the review ledgers of merged PRs per agent (ADR-0028), so the
// decision to keep a reviewer as a subagent, fold it into another or drop it
// rests on data: how often it runs, how many findings it reports and how many
// survive verification.
//
// Usage: node .claude/scripts/review-stats.mjs [--limit <n>] [--input <file.json>]
//   --input reads the output of
//   `gh pr list --state merged --limit <n> --json number,body` from a file
//   instead of calling gh.
//
// The ledger is a Markdown table that /review writes and /deliver copies into
// the PR body (docs/engineering/12-ai-workflow.md, "Evaluación de los agentes"):
//
//   | Agent | Severity | Verdict | Finding |
//   |---|---|---|---|
//   | code-reviewer | blocking | upheld | packages/core/src/a.ts:42 — ... |
//   | security-reviewer | — | none | — |

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** Verdicts a ledger row can carry. */
export const VERDICTS = ["upheld", "dismissed", "unverified", "none"];

/**
 * Extracts the ledger rows of one PR body.
 *
 * @param {string} body PR body.
 * @returns {{ agent: string, severity: string, verdict: string }[]} Rows in order.
 */
export function parseLedger(body) {
  const start = body.search(/^\|\s*Agent\s*\|\s*Severity\s*\|\s*Verdict\s*\|/m);
  if (start === -1) return [];
  const rows = [];
  for (const line of body.slice(start).split("\n").slice(2)) {
    if (!line.startsWith("|")) break;
    const [agent, severity, verdict] = line
      .split("|")
      .slice(1)
      .map((c) => c.trim());
    if (agent && VERDICTS.includes(verdict)) rows.push({ agent, severity, verdict });
  }
  return rows;
}

/**
 * Aggregates ledgers per agent.
 *
 * @param {{ number: number, body: string }[]} prs Merged PRs.
 * @returns {Map<string, { runs: number, upheld: number, dismissed: number, unverified: number }>}
 *   `runs` counts the PRs in which the agent appears at all.
 */
export function aggregate(prs) {
  const stats = new Map();
  for (const pr of prs) {
    const seen = new Set();
    for (const row of parseLedger(pr.body ?? "")) {
      const s = stats.get(row.agent) ?? { runs: 0, upheld: 0, dismissed: 0, unverified: 0 };
      if (!seen.has(row.agent)) {
        s.runs++;
        seen.add(row.agent);
      }
      if (row.verdict !== "none") s[row.verdict]++;
      stats.set(row.agent, s);
    }
  }
  return stats;
}

/**
 * Formats the aggregate as a Markdown table.
 *
 * @param {ReturnType<typeof aggregate>} stats
 * @param {number} prCount PRs read, with or without a ledger.
 * @returns {string} The report.
 */
export function formatStats(stats, prCount) {
  const rows = [...stats]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([agent, s]) => {
      const verified = s.upheld + s.dismissed;
      const precision = verified === 0 ? "—" : `${Math.round((s.upheld / verified) * 100)}%`;
      return `| ${agent} | ${s.runs} | ${s.upheld} | ${s.dismissed} | ${s.unverified} | ${precision} |`;
    });
  return [
    `${prCount} merged PRs read; ${stats.size} agents with a ledger.`,
    "",
    "| agent | runs | upheld | dismissed | unverified | precision |",
    "|---|---|---|---|---|---|",
    ...rows,
  ].join("\n");
}

function main(argv) {
  let limit = "50";
  let input;
  for (let i = 0; i < argv.length; i += 2) {
    if (argv[i] === "--limit" && argv[i + 1]) limit = argv[i + 1];
    else if (argv[i] === "--input" && argv[i + 1]) input = argv[i + 1];
    else {
      console.error(
        "Usage: node .claude/scripts/review-stats.mjs [--limit <n>] [--input <file.json>]",
      );
      return 2;
    }
  }
  const json = input
    ? readFileSync(input, "utf8")
    : execFileSync(
        "gh",
        ["pr", "list", "--state", "merged", "--limit", limit, "--json", "number,body"],
        {
          encoding: "utf8",
        },
      );
  const prs = JSON.parse(json);
  console.log(formatStats(aggregate(prs), prs.length));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
