import { spawnSync } from "node:child_process";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const PACKAGE_DIR = fileURLToPath(new URL("..", import.meta.url));

let installDir: string;

// An installation of the built binary where `@atium/core` is missing.
beforeAll(async () => {
  installDir = await mkdtemp(path.join(tmpdir(), "atium-no-core-"));
  const copied = ["dist", "package.json", path.join("node_modules", "commander")];
  await Promise.all(
    copied.map((name) =>
      cp(path.join(PACKAGE_DIR, name), path.join(installDir, name), {
        recursive: true,
        dereference: true,
      }),
    ),
  );
});

afterAll(async () => {
  await rm(installDir, { recursive: true, force: true });
});

function runBin(...args: string[]): { status: number | null; stderr: string } {
  const bin = path.join(installDir, "dist", "bin.js");
  return spawnSync(process.execPath, [bin, ...args], { cwd: installDir, encoding: "utf8" });
}

// 18-cli-config.md §26.2: never Node's 1, which would read as a failed gate.
describe("the atium binary without @atium/core", () => {
  it.each([
    ["0", ["init"], 0],
    ["3 with --strict", ["init", "--strict"], 3],
  ])("reports an internal error and exits with %s", (_case, args, expected) => {
    const { status, stderr } = runBin(...args);

    expect(stderr).toContain("internal error");
    expect(stderr).not.toContain("ERR_MODULE_NOT_FOUND");
    expect(status).toBe(expected);
  });

  it("still prints the help", () => {
    expect(runBin("--help")).toMatchObject({ status: 0, stderr: "" });
  });
});
