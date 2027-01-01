import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FakeLogger } from "@atium/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { titlesOf, writeFiles } from "../test/project.js";
import { playwrightSpec } from "../test/source.js";
import { indexFiles } from "./index-files.js";

// 1 MiB, from docs/design/03-linter.md §11.4. A literal, so a change of the constant fails here.
const LIMIT_BYTES = 1_048_576;

const specWith = (title: string): string => playwrightSpec(`test("${title}", () => {});`);

/** Ends a source with a comment that gives it an exact size in bytes. */
function padTo(bytes: number, source: string, filler: string): string {
  const start = `${source}\n//`;
  const missing = bytes - Buffer.byteLength(start);
  const width = Buffer.byteLength(filler);
  return start + filler.repeat(Math.floor(missing / width)) + "x".repeat(missing % width);
}

describe("indexFiles size limit", () => {
  let root: string;

  beforeEach(async () => {
    root = await realpath(await mkdtemp(path.join(tmpdir(), "atium-index-size-")));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  // With two-byte characters, the file over the limit has about half as many characters.
  it.each([
    ["one-byte", "x"],
    ["two-byte", "ñ"],
  ])(
    "indexes a file of exactly 1 MiB and leaves out one a byte larger, with a warning: %s characters",
    async (_name, filler) => {
      const logger = new FakeLogger();
      const sources = {
        "exact.spec.ts": padTo(LIMIT_BYTES, specWith("fits"), filler),
        "tests/over.spec.ts": padTo(LIMIT_BYTES + 1, specWith("is too large"), filler),
        "z.spec.ts": specWith("pays"),
      };
      await writeFiles(root, sources);

      const indexed = await indexFiles({
        root,
        files: Object.keys(sources).map((file) => path.join(root, file)),
        settingsOf: () => ({ assertFunctionNames: [], i18n: false }),
        logger,
      });

      expect(titlesOf(indexed)).toEqual([
        ["exact.spec.ts", ["fits"]],
        ["z.spec.ts", ["pays"]],
      ]);
      expect(logger.entries).toEqual([
        {
          level: "warn",
          message: expect.any(String) as unknown,
          context: expect.objectContaining({ file: "tests/over.spec.ts" }) as unknown,
        },
      ]);
    },
  );
});
