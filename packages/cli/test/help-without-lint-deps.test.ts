import { spawnSync } from "node:child_process";
import { cp } from "node:fs/promises";
import * as path from "node:path";
import { expect, it } from "vitest";
import { HELP } from "../src/messages.js";
import { useTempDir } from "./temp-dir.js";

const PACKAGE_DIR = path.join(import.meta.dirname, "..");
const installDir = useTempDir("atium-no-lint-deps-");

// 05-performance.md, "Arranque del CLI": only Commander is installed, so the
// help fails if it loads ESLint, the plugin, suite-index or a reporter.
it("AC-2: atium --help lists lint without ESLint or the reporters installed", async () => {
  for (const name of ["dist", "package.json", "node_modules/commander"]) {
    const options = { recursive: true, dereference: true };
    await cp(path.join(PACKAGE_DIR, name), path.join(installDir(), name), options);
  }

  const bin = path.join(installDir(), "dist/bin.js");
  const result = spawnSync(process.execPath, [bin, "--help"], { encoding: "utf8" });

  // Commander wraps the description.
  expect(result.stdout.replaceAll(/\s+/g, " ")).toContain(
    `lint [paths...] ${HELP.lint.description}`,
  );
  expect(result).toMatchObject({ status: 0, stderr: "" });
});
