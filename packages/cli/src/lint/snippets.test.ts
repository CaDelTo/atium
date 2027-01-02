import type { ReportFinding } from "@atium/core";
import { aFinding } from "@atium/core/testing";
import { describe, expect, it } from "vitest";
import { createSnippetReader } from "./snippets.js";

const FILE = "a.spec.ts";

function findingAt(line: number): ReportFinding {
  const finding = aFinding().with({ location: { file: FILE, line, column: 1 } });
  return { ...finding.build(), baselineState: "new" };
}

// 03-linter.md §11.2.
describe("createSnippetReader", () => {
  it.each<[string, [file: string, line: number], string | undefined]>([
    ["shows a node after the secret", [FILE, 1], "code"],
    ["hides a node that starts on the line of the secret", [FILE, 2], undefined],
    ["hides a node with the secret in the middle", [FILE, 3], undefined],
    ["hides a node that ends on the line of the secret", [FILE, 4], undefined],
    ["shows a node before the secret", [FILE, 5], "code"],
    ["shows a node when the secret is in another file", ["b.spec.ts", 3], "code"],
  ])("%s", (_case, [file, secretLine], expected) => {
    const finding = findingAt(2);
    const secrets = new Map([[file, new Set([secretLine])]]);

    const read = createSnippetReader([{ finding, code: "code", endLine: 4 }], secrets);

    expect(read(finding)).toBe(expected);
  });

  it("finds the node by fingerprint, location and rule, not by identity", () => {
    const nodes = [1, 2].map((line) => ({
      finding: findingAt(line),
      code: `line ${String(line)}`,
      endLine: line,
    }));

    const read = createSnippetReader(nodes, new Map());

    expect(read(findingAt(2))).toBe("line 2");
    expect(read(findingAt(3))).toBeUndefined();
    expect(read({ ...findingAt(1), ruleId: "E2E002" })).toBeUndefined();
  });
});
