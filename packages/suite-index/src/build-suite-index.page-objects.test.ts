import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FakeLogger } from "@atium/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { writeFiles } from "../test/project.js";
import { buildSuiteIndex } from "./build-suite-index.js";
import type { FileSettings } from "./suite-index.js";

const settings = { assertFunctionNames: [], i18n: false };

// 03-linter.md §11.4 ("Ajustes") and §11.1 (`pageObjectDirs`).
describe("buildSuiteIndex, Page Objects", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), "atium-suite-index-"));
    await writeFiles(root, {
      "tests/checkout.spec.ts": "export {};",
      "tests/pages/cart.ts": "export {};",
      "tests/pages/shared/header.ts": "export {};",
    });
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  async function pageObjects(
    settingsOf: (file: string) => FileSettings,
  ): Promise<readonly string[]> {
    const logger = new FakeLogger();
    const { files } = await buildSuiteIndex({
      root,
      include: ["."],
      exclude: [],
      settingsOf,
      logger,
    });
    return files.filter((file) => file.isPageObject === true).map((file) => file.path);
  }

  it.each([
    ["a glob", ["tests/pages/**"], ["tests/pages/cart.ts", "tests/pages/shared/header.ts"]],
    ["a directory", ["tests/pages"], ["tests/pages/cart.ts", "tests/pages/shared/header.ts"]],
    ["a glob that does not cross directories", ["tests/pages/*"], ["tests/pages/cart.ts"]],
    ["an empty list", [], []],
  ])(
    "marks only the files that pageObjectDirs covers with %s",
    async (_name, pageObjectDirs, expected) => {
      expect(await pageObjects(() => ({ ...settings, pageObjectDirs }))).toEqual(expected);
    },
  );

  it("applies to each file its own pageObjectDirs", async () => {
    const marked = await pageObjects((file) => ({
      ...settings,
      pageObjectDirs: file === "tests/pages/cart.ts" ? ["tests/pages/**"] : [],
    }));

    expect(marked).toEqual(["tests/pages/cart.ts"]);
  });

  it("marks no file without pageObjectDirs", async () => {
    expect(await pageObjects(() => settings)).toEqual([]);
  });
});
