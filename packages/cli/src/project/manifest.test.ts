import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeRun } from "../../test/fake-io.js";
import { configTemplate } from "../init/config-template.js";
import { run } from "../run.js";
import { readProjectManifest } from "./manifest.js";

const BOM = "\uFEFF";
const MANIFEST = JSON.stringify({
  devDependencies: { "@atium/core": "0.1.0", "@playwright/test": "1.0.0" },
});

let cwd: string;

beforeEach(async () => {
  cwd = await mkdtemp(path.join(tmpdir(), "atium-manifest-"));
});

afterEach(async () => {
  await rm(cwd, { recursive: true, force: true });
});

describe("package.json with a BOM", () => {
  it("AC-1: atium init detects the frameworks of a package.json with a BOM as without it", async () => {
    await writeFile(path.join(cwd, "package.json"), BOM + MANIFEST);
    const options = fakeRun(["init"], { cwd });

    const code = await run(options);

    expect(code).toBe(0);
    expect(await readFile(path.join(cwd, "atium.config.ts"), "utf8")).toBe(
      configTemplate(["playwright"]),
    );
    expect(options.stderr.text).toBe("");
  });

  it.each([
    ["with a BOM", BOM],
    ["without a BOM", ""],
  ])("AC-1: readProjectManifest detects the project %s", async (_case, prefix) => {
    await writeFile(path.join(cwd, "package.json"), prefix + MANIFEST);

    expect(await readProjectManifest(cwd)).toEqual({
      kind: "detected",
      project: { adapters: ["playwright"], hasConfigPackage: true },
    });
  });
});
