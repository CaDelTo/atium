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

/**
 * Extensions of the files the suite index covers: every extension TypeScript
 * parses as code, because Atium supports TypeScript and JavaScript projects.
 *
 * Source: 03-linter.md §11.4 and 01-requirements.md §8 (#70).
 */
export const INDEXED_EXTENSIONS = Object.freeze([
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
] as const);

/**
 * Globs the suite index always excludes: the default `ignores` of ESLint 9,
 * so the index covers the same files as the rules that run in ESLint.
 *
 * Source: 03-linter.md §11.4 and §11.10 (#70).
 */
export const IGNORED_PATHS = Object.freeze(["**/node_modules/**", ".git/**"] as const);

/**
 * Largest file the suite index reads, in bytes: 1 MiB. A larger one is
 * generated code or a bundle, and is left out with a warning. It also limits
 * each `tsconfig.json` and the files it extends.
 *
 * Source: 03-linter.md §11.4 (#70).
 */
export const MAX_INDEXED_FILE_BYTES = 1_048_576;

/**
 * Calls the suite index follows from a test to a helper: 2 reaches a helper
 * that a helper of the test calls (E2E006b).
 *
 * Source: 03-linter.md §11.4.
 */
export const HELPER_LEVELS = 2;
