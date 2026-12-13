// Run with `pnpm test:claude` (part of `pnpm verify`).
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { collectBenchmarks, compare, formatComparison, packageDirsOf } from "./bench-compare.mjs";

describe("packageDirsOf", () => {
  it("maps files to their package, including grouped packages", () => {
    assert.deepEqual(
      packageDirsOf([
        "packages/core/src/a.ts",
        "packages/core/bench/b.bench.ts",
        "packages/storage/sqlite/src/c.ts",
        "docs/design/x.md",
      ]),
      ["packages/core", "packages/storage/sqlite"],
    );
  });
});

describe("collectBenchmarks", () => {
  it("finds benchmarks at any depth and keys them by a path relative to packages/", () => {
    const report = {
      testResults: [
        {
          name: "/tmp/atium-bench-x/base/packages/core/bench/a.bench.ts",
          assertionResults: [
            { benchmarks: [{ tasks: [{ name: "assertNever", latency: { mean: 0.5, rme: 2 } }] }] },
          ],
        },
      ],
    };
    assert.deepEqual(
      [...collectBenchmarks(report)],
      [["packages/core/bench/a.bench.ts > assertNever", { mean: 0.5, rme: 2 }]],
    );
  });

  it("accepts a flat mean as well as latency.mean", () => {
    const found = collectBenchmarks({
      files: [
        { filepath: "packages/cli/bench/h.bench.ts", benchmarks: [{ name: "help", mean: 3 }] },
      ],
    });
    assert.deepEqual(found.get("packages/cli/bench/h.bench.ts > help"), {
      mean: 3,
      rme: undefined,
    });
  });
});

describe("compare", () => {
  const b = (mean, rme = 1) => ({ mean, rme });

  it("flags a benchmark more than 20% slower as a regression", () => {
    const [row] = compare(new Map([["x", b(1)]]), new Map([["x", b(1.25)]]));
    assert.equal(row.status, "REGRESSION");
    assert.equal(Math.round(row.change), 25);
  });

  it("accepts exactly 20% slower", () => {
    const [row] = compare(new Map([["x", b(1)]]), new Map([["x", b(1.2)]]));
    assert.equal(row.status, "OK");
  });

  it("marks benchmarks missing from the base as new", () => {
    const [row] = compare(new Map(), new Map([["x", b(1)]]));
    assert.equal(row.status, "NEW");
  });

  it("marks results with a large margin of error as unreliable", () => {
    const [row] = compare(new Map([["x", b(1)]]), new Map([["x", b(1, 15)]]));
    assert.equal(row.unreliable, true);
  });
});

describe("formatComparison", () => {
  it("heads the table with REGRESSION when any row regressed", () => {
    const text = formatComparison(
      compare(new Map([["x", { mean: 1 }]]), new Map([["x", { mean: 2 }]])),
    );
    assert.match(text, /^REGRESSION/);
    assert.match(text, /\| x \| 1\.0000 \| 2\.0000 \| \+100\.0% \| REGRESSION \|/);
  });
});
