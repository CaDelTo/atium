#!/usr/bin/env node
// Records that `delivery-auditor` approved a task, so open-pr.mjs can refuse
// to publish a branch that skipped the audit (ADR-0028). /deliver used to
// check this precondition only in its prompt; the article behind ADR-0028
// recommends enforcing hard preconditions inside the tools.
//
// Usage: node .claude/scripts/delivery-approval.mjs <issue>
//   Run from /review right after `delivery-auditor` answers APROBADO.
//
// The mark lives in the worktree's own git dir (never committed) and records
// HEAD at approval time. open-pr.mjs accepts the branch if the approved commit
// is HEAD or an ancestor of it: fixes after the audit are covered by the second
// pass of `code-reviewer`, /verify and the CI (ADR-0026). This is a guard
// against skipping a step, not a security control: the agent could write the
// mark itself.

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** File name of the mark inside the git dir. */
export const MARK_FILE = "atium-delivery-approved";

/**
 * Builds the content of the mark.
 *
 * @param {string} issue Issue number.
 * @param {string} sha HEAD at approval time.
 * @returns {string} One line: `<issue> <sha>`.
 */
export function markContent(issue, sha) {
  if (!/^\d+$/.test(issue)) throw new Error(`"${issue}" is not an issue number.`);
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`"${sha}" is not a full commit SHA.`);
  return `${issue} ${sha}\n`;
}

/**
 * Parses the mark and checks it belongs to the branch being delivered.
 *
 * @param {string | undefined} content Content of the mark, or `undefined` if there is none.
 * @param {string} branch Task branch `<type>/<issue>-<name>`.
 * @returns {{ sha?: string, problem?: string }} The approved commit, or why delivery must stop.
 */
export function readApproval(content, branch) {
  const missing =
    "delivery-auditor has not approved this branch: run /review and, when delivery-auditor " +
    'answers APROBADO, `node .claude/scripts/delivery-approval.mjs <issue>` (docs/engineering/12-ai-workflow.md, "Pipeline de entrega").';
  if (content === undefined) return { problem: missing };
  const match = /^(\d+) ([0-9a-f]{40})\s*$/.exec(content);
  if (!match) return { problem: `The approval mark is malformed. ${missing}` };
  const issue = /^[a-z]+\/(\d+)-/.exec(branch)?.[1];
  if (match[1] !== issue) {
    return { problem: `The approval mark is for #${match[1]}, not for ${branch}. ${missing}` };
  }
  return { sha: match[2] };
}

/**
 * Path of the mark for the current worktree.
 *
 * @returns {string} Absolute path inside the git dir.
 */
export function markPath() {
  const gitDir = execFileSync("git", ["rev-parse", "--absolute-git-dir"], {
    encoding: "utf8",
  }).trim();
  return join(gitDir, MARK_FILE);
}

/**
 * Checks the mark against HEAD of the current worktree.
 *
 * @param {string} branch Task branch being delivered.
 * @returns {string | undefined} Why delivery must stop, or `undefined` if it can go on.
 */
export function approvalProblem(branch) {
  let content;
  try {
    content = readFileSync(markPath(), "utf8");
  } catch {
    content = undefined;
  }
  const { sha, problem } = readApproval(content, branch);
  if (problem) return problem;
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", sha, "HEAD"], { stdio: "ignore" });
    return undefined;
  } catch {
    return `The approved commit ${sha.slice(0, 12)} is not in HEAD (history rewritten or another branch). Run /review again.`;
  }
}

function main(argv) {
  if (argv.length !== 1) {
    console.error("Usage: node .claude/scripts/delivery-approval.mjs <issue>");
    return 2;
  }
  try {
    const status = execFileSync("git", ["status", "--porcelain"], { encoding: "utf8" });
    if (status.trim()) {
      console.error("The working tree is not clean: commit before marking the audit as approved.");
      return 2;
    }
    const sha = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    writeFileSync(markPath(), markContent(argv[0], sha));
    console.log(`Marked #${argv[0]} as approved at ${sha.slice(0, 12)}.`);
    return 0;
  } catch (error) {
    console.error(error.message);
    return 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
