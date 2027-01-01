import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { SuiteFile } from "../src/suite-index.js";

/**
 * Writes files under a directory and creates the directories they need.
 *
 * @param directory - Where to write them.
 * @param files - The source of each file by its POSIX path relative to `directory`.
 */
export async function writeFiles(
  directory: string,
  files: Readonly<Record<string, string>>,
): Promise<void> {
  for (const [file, source] of Object.entries(files)) {
    const target = path.join(directory, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, source);
  }
}

/**
 * Reduces indexed files to what identifies them in an assertion.
 *
 * @param files - The files of an index.
 * @returns The path of each file and the titles of its tests, in order.
 */
export function titlesOf(files: readonly SuiteFile[]): (readonly [string, readonly string[]])[] {
  return files.map(({ path: file, index }) => [file, index.tests.map((test) => test.fullTitle)]);
}
