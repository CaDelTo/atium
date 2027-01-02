import { describe, expect, it } from "vitest";
import { analyzerReturning, baseContext, findingAt } from "./fakes.test-support.js";
import { runAnalyzers } from "./run-analyzers.js";

describe("runAnalyzers with findings that compare equal", () => {
  it("keeps them in the order of the analyzers and of what each one returned", async () => {
    // Same location, rule and fingerprint: only the message tells them apart.
    const tied = (message: string) => ({
      ...findingAt("lint", "tests/a.spec.ts", 1),
      message,
    });

    const { findings } = await runAnalyzers(
      [
        analyzerReturning("first", [tied("1"), tied("2")]),
        analyzerReturning("second", [tied("3"), tied("4")]),
      ],
      baseContext(),
    );

    expect(findings.map((finding) => finding.message)).toEqual(["1", "2", "3", "4"]);
  });
});
