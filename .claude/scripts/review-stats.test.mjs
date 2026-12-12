// Run with `pnpm test:claude` (part of `pnpm verify`).
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { aggregate, formatStats, parseLedger } from "./review-stats.mjs";

const ledger = (rows) =>
  [
    "Closes #1",
    "",
    "| Agent | Severity | Verdict | Finding |",
    "|---|---|---|---|",
    ...rows,
    "",
    "## Other",
  ].join("\n");

describe("parseLedger", () => {
  it("reads every row until the table ends", () => {
    const body = ledger([
      "| code-reviewer | blocking | upheld | a.ts:1 — x |",
      "| security-reviewer | — | none | — |",
    ]);
    assert.deepEqual(parseLedger(body), [
      { agent: "code-reviewer", severity: "blocking", verdict: "upheld" },
      { agent: "security-reviewer", severity: "—", verdict: "none" },
    ]);
  });

  it("returns nothing for a PR without a ledger", () => {
    assert.deepEqual(parseLedger("Closes #1\n\n## What\n"), []);
  });

  it("skips rows with an unknown verdict", () => {
    assert.deepEqual(parseLedger(ledger(["| code-reviewer | blocking | maybe | x |"])), []);
  });
});

describe("aggregate", () => {
  it("counts runs once per PR and findings per verdict", () => {
    const stats = aggregate([
      {
        number: 1,
        body: ledger([
          "| code-reviewer | blocking | upheld | x |",
          "| code-reviewer | important | dismissed | y |",
        ]),
      },
      { number: 2, body: ledger(["| code-reviewer | — | none | — |"]) },
      { number: 3, body: "no ledger" },
    ]);
    assert.deepEqual(stats.get("code-reviewer"), {
      runs: 2,
      upheld: 1,
      dismissed: 1,
      unverified: 0,
    });
  });
});

describe("formatStats", () => {
  it("shows precision over verified findings only", () => {
    const text = formatStats(
      new Map([["code-reviewer", { runs: 2, upheld: 3, dismissed: 1, unverified: 5 }]]),
      3,
    );
    assert.match(text, /\| code-reviewer \| 2 \| 3 \| 1 \| 5 \| 75% \|/);
  });

  it("shows a dash when nothing was verified", () => {
    const text = formatStats(
      new Map([["x", { runs: 1, upheld: 0, dismissed: 0, unverified: 0 }]]),
      1,
    );
    assert.match(text, /\| x \| 1 \| 0 \| 0 \| 0 \| — \|/);
  });
});
