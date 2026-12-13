// Run with `pnpm test:claude` (part of `pnpm verify`).
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  formatReport,
  MAX_LINES_PER_STEP,
  stepsFor,
  stripAnsi,
  summarize,
} from "./verify-summary.mjs";

describe("stepsFor", () => {
  it("runs every step of pnpm verify without a filter", () => {
    assert.deepEqual(
      stepsFor(undefined).map((s) => s.tool),
      ["format", "lint", "typecheck", "deps", "unused", "dupes", "test", "test:claude"],
    );
  });

  it("limits typecheck and tests to the filtered package", () => {
    const steps = stepsFor("@atium/core");
    assert.deepEqual(steps.find((s) => s.tool === "test")?.args, [
      "--filter",
      "@atium/core",
      "test",
    ]);
    assert.equal(
      steps.some((s) => s.tool === "deps"),
      false,
    );
  });
});

describe("summarize", () => {
  it("keeps the lines that point at a problem and drops turbo noise", () => {
    const output = [
      "• Packages in scope: @atium/core",
      "@atium/core:typecheck: cache miss, executing 1234",
      "@atium/core:typecheck: src/a.ts(3,5): error TS2322: Type 'string' is not assignable.",
      "Tasks: 0 successful, 1 total",
    ].join("\n");
    assert.deepEqual(summarize("typecheck", output), [
      "@atium/core:typecheck: src/a.ts(3,5): error TS2322: Type 'string' is not assignable.",
    ]);
  });

  it("keeps every line of tools whose output is the finding list", () => {
    assert.deepEqual(summarize("unused", "Unused exports (1)\nfoo  packages/core/src/a.ts:3:14"), [
      "Unused exports (1)",
      "foo  packages/core/src/a.ts:3:14",
    ]);
  });

  it("falls back to the tail when no line matches", () => {
    assert.deepEqual(summarize("test", "something went wrong\nexit 1"), [
      "something went wrong",
      "exit 1",
    ]);
  });

  it("truncates long outputs and says how much was cut", () => {
    const output = Array.from({ length: MAX_LINES_PER_STEP + 5 }, (_, i) => `error ${i}`).join(
      "\n",
    );
    const lines = summarize("lint", output);
    assert.equal(lines.length, MAX_LINES_PER_STEP + 1);
    assert.equal(lines.at(-1), "… (+5 more lines)");
  });

  it("removes colour codes before matching", () => {
    assert.equal(stripAnsi("\u001b[31mFAIL\u001b[39m a.test.ts"), "FAIL a.test.ts");
  });
});

describe("formatReport", () => {
  it("prints PASS with the steps that ran", () => {
    assert.equal(
      formatReport([
        { tool: "format", ok: true, lines: [] },
        { tool: "test", ok: true, lines: [] },
      ]),
      "PASS (format, test)",
    );
  });

  it("prints one section per failing step", () => {
    const report = formatReport([
      { tool: "format", ok: true, lines: [] },
      { tool: "test", ok: false, lines: ["FAIL a.test.ts"] },
    ]);
    assert.match(report, /^FAIL \(1 of 2 steps\)/);
    assert.match(report, /Passed: format/);
    assert.match(report, /## test\nFAIL a\.test\.ts/);
  });
});
