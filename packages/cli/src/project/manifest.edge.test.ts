import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readProjectManifest } from "./manifest.js";

const BOM = "\uFEFF";

let cwd: string;

beforeEach(async () => {
  cwd = await mkdtemp(path.join(tmpdir(), "atium-manifest-edge-"));
});

afterEach(async () => {
  await rm(cwd, { recursive: true, force: true });
});

describe("package.json that is still invalid after the leading BOM is ignored", () => {
  it.each([
    ["holds only a BOM", BOM],
    ["has invalid JSON after the BOM", `${BOM}{`],
    ["starts with two BOMs", `${BOM}${BOM}{}`],
    ["has a BOM after leading whitespace", ` ${BOM}{}`],
  ])("reports it as unreadable when it %s", async (_case, text) => {
    await writeFile(path.join(cwd, "package.json"), text);

    const read = await readProjectManifest(cwd);

    expect(read.kind).toBe("unreadable");
  });
});
