/**
 * Calls that write a file when their first argument is a literal path, for
 * the `fileWrites` of a test (E2E008). They match by the method or function
 * name, on any object or none, like `fs.writeFile` or an imported `writeFile`.
 *
 * Source: 03-linter.md §11.4 (decided in #69; v1-34 extends the list).
 */
export const FILE_WRITE_CALLS = Object.freeze([
  "writeFile",
  "writeFileSync",
  "appendFile",
  "appendFileSync",
] as const);

/**
 * Calls that read a file when their first argument is a literal path, for
 * the `fileReads` of a test (E2E008). They match like {@link FILE_WRITE_CALLS}.
 *
 * Source: 03-linter.md §11.4 (decided in #69; v1-34 extends the list).
 */
export const FILE_READ_CALLS = Object.freeze(["readFile", "readFileSync"] as const);
