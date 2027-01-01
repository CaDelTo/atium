import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FakeLogger, HEAVY_TEST_TIMEOUT_MS } from "@atium/core/testing";
import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { titlesOf, writeFiles } from "../test/project.js";
import { playwrightSpec } from "../test/source.js";
import { indexFiles } from "./index-files.js";

// Each run reads and parses every file.
const runOptions = { seed: 20261231, numRuns: 25 };

const specWith = (title: string): string => playwrightSpec(`test("${title}", () => {});`);

describe("indexFiles", () => {
  let root: string;

  beforeEach(async () => {
    root = await realpath(await mkdtemp(path.join(tmpdir(), "atium-index-files-")));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it(
    "AC-3: gives the same index for any order of the files",
    async () => {
      await writeFiles(root, {
        "B.spec.ts": specWith("refunds"),
        "a-b.spec.ts": specWith("ships"),
        "a.spec.ts": specWith("pays"),
        "a/z.spec.ts": specWith("signs in"),
      });
      const files = ["B.spec.ts", "a-b.spec.ts", "a.spec.ts", "a.spec.ts", "a/z.spec.ts"].map(
        (file) => path.join(root, file),
      );
      const anyOrder = fc.shuffledSubarray(files, { minLength: files.length });

      await fc.assert(
        fc.asyncProperty(anyOrder, async (shuffled) => {
          const logger = new FakeLogger();

          const indexed = await indexFiles({
            root,
            files: shuffled,
            settingsOf: () => ({ assertFunctionNames: [], i18n: false }),
            logger,
          });

          // Code-unit order, which differs from the order of a locale.
          expect(titlesOf(indexed)).toEqual([
            ["B.spec.ts", ["refunds"]],
            ["a-b.spec.ts", ["ships"]],
            ["a.spec.ts", ["pays"]],
            ["a/z.spec.ts", ["signs in"]],
          ]);
          expect(logger.entries).toEqual([]);
        }),
        runOptions,
      );
    },
    HEAVY_TEST_TIMEOUT_MS,
  );
});
