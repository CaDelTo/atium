import { createRedactor, lintFingerprint, RedactConfigSchema, ruleDocsUrl } from "@atium/core";
import type { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import { toFindings } from "./findings.js";
import type { LintedFile, LintFindings } from "./findings.js";
import type { CatalogRule } from "./rule-catalog.js";

// Expected values come from 03-linter.md §11.2, §11.5, §11.8 and §11.10.

const FILE = "a.spec.ts";
const WAIT = "atium/no-hard-wait";
const SECRET = "atium/no-hardcoded-secret";

const VALUES = {
  severity: "warning",
  category: "reliability",
  confidence: "high",
  source: "rule",
} as const;
const byEslintName = new Map<string, CatalogRule>([
  [WAIT, { code: "E2E001", ...VALUES }],
  ["atium/no-focused-test", { code: "E2E010", ...VALUES }],
  ["playwright/no-focused-test", { code: "E2E010", ...VALUES }],
  [SECRET, { code: "E2E012", ...VALUES }],
]);

type Range = readonly [line: number, column: number, endLine: number, endColumn: number];

function report(
  ruleId: string | null,
  range: Range,
  extra: Partial<Linter.LintMessage> = {},
): Linter.LintMessage {
  const [line, column, endLine, endColumn] = range;
  return { ruleId, severity: 1, message: "Wait.", line, column, endLine, endColumn, ...extra };
}

function convert(
  source: string,
  messages: Linter.LintMessage[],
  rest: Partial<LintedFile> = {},
): LintFindings {
  const file = { file: FILE, source, messages, suppressedMessages: [], index: undefined, ...rest };
  const redactor = createRedactor(RedactConfigSchema.parse({}));
  return toFindings([file], { descriptors: [], byEslintName }, redactor);
}

const fingerprint = (nodeCode: string, titlePath: string[] = [], occurrence = 0) =>
  lintFingerprint({ ruleId: "E2E001", file: FILE, titlePath, nodeCode, occurrence });

const lines = (start: number, end: number) => ({
  start: { line: start, column: 1 },
  end: { line: end, column: 99 },
});

function indexedTest(titlePath: string[], start: number, end: number) {
  const calls = { actions: [], assertions: [], calls: [] };
  const state = { moduleReads: [], moduleWrites: [], fileReads: [], fileWrites: [] };
  const range = lines(start, end);
  return { titlePath, fullTitle: "", isStatic: true, range, ...calls, ...state };
}

describe("toFindings", () => {
  it("builds the finding from the catalogue, and ignores other rules and parse errors", () => {
    const range: Range = [1, 1, 1, 7];

    const { findings } = convert("wait()", [
      report(null, range),
      report("no-var", range),
      report(WAIT, range),
    ]);

    expect(findings).toEqual([
      {
        ...VALUES,
        analyzer: "lint",
        ruleId: "E2E001",
        message: "Wait.",
        location: { file: FILE, line: 1, column: 1 },
        fingerprint: fingerprint("wait()"),
        docsUrl: ruleDocsUrl("E2E001"),
        baselineState: "new",
      },
    ]);
  });

  it.each<[string, [source: string, code: string], Range]>([
    ["on the first line, after a BOM", ["\uFEFFwait();", "wait()"], [1, 1, 1, 7]],
    ["over \\r\\n lines", ["//\r\npage\r\n  .wait();", "page\r\n  .wait()"], [2, 1, 3, 10]],
    ["after a U+2028 line separator", ["/*\u2028*/wait();", "wait()"], [2, 3, 2, 9]],
  ])("reads the code of a node %s", (_case, [source, code], range) => {
    const { findings, nodes } = convert(source, [report(WAIT, range)]);

    expect(nodes).toEqual([{ finding: findings[0], code, endLine: range[2] }]);
    expect(findings[0]?.fingerprint).toBe(fingerprint(code));
  });

  it.each([
    ["the innermost test", 4, ["cart", "pays", "twice"]],
    ["the test, not its describe", 3, ["cart", "pays"]],
    ["the describe, outside its tests", 7, ["cart"]],
    ["nothing, at module level", 10, []],
  ])("identifies a finding by the titles of %s", (_case, line, titlePath) => {
    const index = {
      describes: [{ titlePath: ["cart"], range: lines(1, 9) }],
      tests: [indexedTest(["cart", "pays"], 2, 5), indexedTest(["cart", "pays", "twice"], 4, 4)],
    };
    const source = "wait()\n".repeat(10);

    const { findings } = convert(source, [report(WAIT, [line, 1, line, 7])], { index });

    expect(findings[0]?.fingerprint).toBe(fingerprint("wait()", titlePath));
  });

  it("leaves out of a describe the code that starts right where it ends", () => {
    const range = { start: { line: 1, column: 1 }, end: { line: 1, column: 7 } };
    const index = { describes: [{ titlePath: ["cart"], range }], tests: [] };

    const { findings } = convert("suite;wait()", [report(WAIT, [1, 7, 1, 13])], { index });

    expect(findings[0]?.fingerprint).toBe(fingerprint("wait()"));
  });

  it("numbers identical findings by position", () => {
    const messages = [report(WAIT, [2, 1, 2, 7]), report(WAIT, [1, 1, 1, 7])];

    const { findings } = convert("wait()\nwait()", messages);

    const byLine = new Map(findings.map((found) => [found.location?.line, found.fingerprint]));
    const expected = [1, 2].map((line) => [line, fingerprint("wait()", [], line - 1)] as const);
    expect(byLine).toEqual(new Map(expected));
  });

  it("keeps the finding of Atium's rule when its equivalent comes first at the same position", () => {
    const messages = [
      report("playwright/no-focused-test", [1, 6, 1, 10], { message: "External." }),
      report("atium/no-focused-test", [1, 6, 1, 10], { message: "Own." }),
    ];

    const { findings } = convert("test.only()", messages);

    expect(findings.map(({ message }) => message)).toEqual(["Own."]);
  });

  it("suggests the first suggestion of ESLint before the autofix, in a file with a BOM", () => {
    const fix = (text: string) => ({ range: [8, 14] as [number, number], text });
    const suggestions = [
      { desc: "First", fix: fix("first()") },
      { desc: "Second", fix: fix("second()") },
    ];

    const { findings } = convert("\uFEFF  await wait();\n", [
      report(WAIT, [1, 9, 1, 15], { suggestions, fix: fix("fixed()") }),
    ]);

    expect(findings[0]?.suggestion).toEqual({ description: "await first();" });
  });

  it("keeps the lines of a silenced secret, and drops a suggestion that touches them", () => {
    const fix = { range: [0, 6] as [number, number], text: "ready()" };

    const { findings, secrets } = convert(
      "wait(); login(`a\nb`);",
      [report(WAIT, [1, 1, 1, 7], { fix })],
      { suppressedMessages: [report(SECRET, [1, 15, 2, 3])] },
    );

    expect(findings).toHaveLength(1);
    expect(findings[0]).not.toHaveProperty("suggestion");
    expect(secrets.get(FILE)).toEqual(new Set([1, 2]));
  });

  it("computes the fingerprint from the code before its redaction", () => {
    const code = 'wait("Bearer abc123")';

    const { findings } = convert(code, [report(WAIT, [1, 1, 1, code.length + 1])]);

    expect(findings[0]?.fingerprint).toBe(fingerprint(code));
  });

  it("keeps a finding that only the equivalent rule reports, with its message", () => {
    const external = report("playwright/no-focused-test", [1, 6, 1, 10], { message: "External." });

    const { findings } = convert("test.only()", [external]);

    expect(findings).toMatchObject([{ ruleId: "E2E010", message: "External." }]);
  });

  it("redacts the message and the suggestion", () => {
    const fix = { range: [0, 6] as [number, number], text: 'wait("Bearer abc123")' };

    const { findings } = convert("wait()", [
      report(WAIT, [1, 1, 1, 7], { message: "Got Bearer abc123", fix }),
    ]);

    expect(findings[0]?.suggestion).toBeDefined();
    expect(JSON.stringify(findings)).not.toContain("abc123");
  });

  it.each<[string, [source: string, from: number, to: number, text: string], string?]>([
    [
      "without their common indentation only",
      ["{\n    wait();\n}", 6, 13, "a();\n      b();\n\n    c();"],
      "a();\n  b();\n\nc();",
    ],
    ["joined with \\n when they end in \\r\\n", ["  a(\r\n    x);\r\n", 10, 11, "y"], "y);"],
    ["on the last one, without a final newline", ["a();\n  wait();", 7, 13, "b()"], "b();"],
    ["as nothing when no text is left", ["  wait();\n", 2, 9, ""]],
  ])("suggests the touched lines %s", (_case, [source, from, to, text], description) => {
    const message = report(WAIT, [1, 1, 1, 2], { fix: { range: [from, to], text } });

    const { findings } = convert(source, [message]);

    expect(findings[0]?.suggestion?.description).toBe(description);
  });

  it.each([
    ["before", 1],
    ["after", 3],
  ])("suggests a fix with a secret on the line %s it", (_case, secretLine) => {
    const fix = { range: [5, 11] as [number, number], text: "ready()" };

    const { findings } = convert("key1\nwait()\nkey2", [report(WAIT, [2, 1, 2, 7], { fix })], {
      suppressedMessages: [report(SECRET, [secretLine, 1, secretLine, 5])],
    });

    expect(findings[0]?.suggestion).toEqual({ description: "ready()" });
  });

  it("takes the line of a message without an end as its only line", () => {
    const start = { severity: 1, message: "Wait.", line: 2, column: 1 } as const;
    const messages = [
      { ...start, ruleId: WAIT },
      { ...start, ruleId: SECRET },
    ];

    const { nodes, secrets } = convert("a\nwait()\nb", messages);

    expect(nodes.map(({ endLine }) => endLine)).toEqual([2, 2]);
    expect(secrets.get(FILE)).toEqual(new Set([2]));
  });
});
