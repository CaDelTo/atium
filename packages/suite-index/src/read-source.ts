import { readFile } from "node:fs/promises";

/**
 * Reads a source file without its byte order mark. ESLint drops it too, so
 * columns match on the first line.
 *
 * @param file - Path of the file.
 * @returns The source.
 */
export async function readSource(file: string): Promise<string> {
  return (await readFile(file, "utf8")).replace(/^\uFEFF/u, "");
}
