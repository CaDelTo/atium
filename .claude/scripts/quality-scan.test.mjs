// Run with `pnpm test:claude` (part of `pnpm verify`).
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  duplicates,
  formatScan,
  inScope,
  jscpdPath,
  MAX_LINES,
  smells,
  unused,
} from "./quality-scan.mjs";

describe("inScope", () => {
  it("covers all of packages/ without a file list", () => {
    const scoped = inScope(undefined);
    assert.equal(scoped("packages/core/src/a.ts"), true);
    assert.equal(scoped("docs/a.md"), false);
  });

  it("covers exactly the listed files otherwise", () => {
    const scoped = inScope(["packages/core/src/a.ts"]);
    assert.equal(scoped("packages/core/src/a.ts"), true);
    assert.equal(scoped("packages/core/src/b.ts"), false);
  });
});

describe("duplicates", () => {
  const report = {
    duplicates: [
      {
        lines: 8,
        firstFile: { name: "packages/core/src/a.ts", start: 1, end: 8 },
        secondFile: { name: "packages/cli/src/b.ts", start: 10, end: 17 },
      },
      {
        lines: 6,
        firstFile: { name: "packages/x/c.ts", start: 1, end: 6 },
        secondFile: { name: "packages/x/d.ts", start: 1, end: 6 },
      },
    ],
  };

  it("keeps blocks where either side is in scope", () => {
    assert.deepEqual(duplicates(report, inScope(["packages/cli/src/b.ts"])), [
      "packages/core/src/a.ts:1-8 ↔ packages/cli/src/b.ts:10-17 (8 lines)",
    ]);
  });

  it("reads the paths jscpd gives relative to packages/", () => {
    const relativeReport = {
      duplicates: [
        {
          lines: 13,
          firstFile: { name: "core/vitest.config.ts", start: 1, end: 13 },
          secondFile: { name: "cli/vitest.config.ts", start: 1, end: 13 },
        },
      ],
    };
    assert.deepEqual(duplicates(relativeReport, inScope(["packages/cli/vitest.config.ts"])), [
      "packages/core/vitest.config.ts:1-13 ↔ packages/cli/vitest.config.ts:1-13 (13 lines)",
    ]);
  });

  it("tolerates a missing report", () => {
    assert.deepEqual(duplicates(undefined, inScope(undefined)), []);
  });
});

describe("jscpdPath", () => {
  it("prefixes packages/ only when it is missing", () => {
    assert.equal(jscpdPath("core/src/a.ts"), "packages/core/src/a.ts");
    assert.equal(jscpdPath("packages/core/src/a.ts"), "packages/core/src/a.ts");
  });
});

describe("unused", () => {
  it("lists unused files and every named item per issue type", () => {
    const report = {
      files: ["packages/core/src/dead.ts", "docs/x.ts"],
      issues: [
        { file: "packages/core/src/a.ts", exports: [{ name: "foo", line: 3 }], types: [] },
        { file: "packages/core/package.json", dependencies: [{ name: "lodash" }] },
      ],
    };
    assert.deepEqual(unused(report, inScope(undefined)), [
      "packages/core/src/dead.ts — file",
      "packages/core/src/a.ts:3 — exports — foo",
      "packages/core/package.json — dependencies — lodash",
    ]);
  });
});

describe("smells", () => {
  it("keeps only smell rules in scope, with relative paths", () => {
    const results = [
      {
        filePath: "/repo/packages/core/src/a.ts",
        messages: [
          { ruleId: "sonarjs/cognitive-complexity", line: 4, message: "Too complex" },
          { ruleId: "no-unused-vars", line: 5, message: "unused" },
          { ruleId: "max-params", line: 9, message: "Too many params" },
        ],
      },
    ];
    assert.deepEqual(smells(results, "/repo", inScope(undefined)), [
      "packages/core/src/a.ts:4 — sonarjs/cognitive-complexity — Too complex",
      "packages/core/src/a.ts:9 — max-params — Too many params",
    ]);
  });
});

describe("formatScan", () => {
  it("prints OK when nothing was found", () => {
    assert.equal(formatScan({ dupes: [], unused: [], smells: [], errors: [] }), "OK");
  });

  it("caps the output and says how much was cut", () => {
    const many = Array.from({ length: MAX_LINES + 10 }, (_, i) => `x${i}`);
    const lines = formatScan({ dupes: many, unused: [], smells: [], errors: [] }).split("\n");
    assert.equal(lines.length, MAX_LINES + 1);
    assert.match(lines.at(-1), /more lines/);
  });
});
