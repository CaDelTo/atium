import { mkdir, writeFile } from "node:fs/promises";
import * as path from "node:path";
import { ReportSchema } from "@atium/core";
import type { ReportFinding } from "@atium/core";
import { run } from "../src/run.js";
import { fakeRun } from "./fake-io.js";
import { useTempDir } from "./temp-dir.js";

/** Text of each file of a project, by relative path. */
export type ProjectFiles = Readonly<Record<string, string>>;

/** A project, and how `atium lint` runs in it. */
export interface LintRun {
  readonly files: ProjectFiles;
  /** Arguments after `atium lint`. */
  readonly argv?: readonly string[];
  readonly isTTY?: boolean;
}

/** Gives each test a new empty project, and runs `atium lint` in it with the files given. */
export function useLintProject(): {
  cwd: () => string;
  lint: (lintRun: LintRun) => Promise<{ code: number; stdout: string; stderr: string }>;
} {
  const cwd = useTempDir("atium-lint-");
  const lint = async ({ files, argv = [], isTTY = false }: LintRun) => {
    for (const [name, text] of Object.entries(files)) {
      const file = path.join(cwd(), name);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, text);
    }
    const written: string[] = [];
    const options = fakeRun(["lint", ...argv], { cwd: cwd() });
    const stdout = { isTTY, write: (chunk: string) => written.push(chunk) };
    const code = await run({ ...options, stdout });
    return { code, stdout: written.join(""), stderr: options.stderr.text };
  };
  return { cwd, lint };
}

/** An `eslint.config.mjs` whose default export can use the plugin as `atium`. */
export function eslintConfig(config: string): ProjectFiles {
  // By URL, because the project has no node_modules.
  const plugin = import.meta.resolve("@atium/eslint-plugin");
  return { "eslint.config.mjs": `import atium from "${plugin}";\nexport default ${config};\n` };
}

/** The findings of a `--format json` output. */
export function findingsOf(stdout: string): readonly ReportFinding[] {
  return ReportSchema.parse(JSON.parse(stdout)).findings;
}
