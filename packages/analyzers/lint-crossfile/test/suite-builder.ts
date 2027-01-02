import { FILE_INDEX_SCHEMA_VERSION, FileIndexSchema } from "@atium/suite-index";
import type {
  FileIndex,
  IndexedLocator,
  IndexedTest,
  ResolvedSuiteFile,
  SuiteIndex,
} from "@atium/suite-index";

/** First and last line of a block, both included. */
type Lines = readonly [first: number, last: number];

/** Immutable builder of a file of a {@link SuiteIndex}. Every method returns a new builder. */
export interface SuiteFileBuilder {
  /**
   * Adds a locator, by default `page.locator(selector)` of Playwright outside
   * every test, each one on the line after the previous one, from line 1.
   */
  withLocator(selector: string | null, overrides?: Partial<IndexedLocator>): SuiteFileBuilder;
  /** Adds a test. */
  withTest(titlePath: readonly string[], lines: Lines): SuiteFileBuilder;
  /** Adds a describe. */
  withDescribe(titlePath: readonly string[], lines: Lines): SuiteFileBuilder;
  /** Marks the file as covered by `pageObjectDirs`. */
  asPageObject(): SuiteFileBuilder;
  /** Builds the file, with its index validated by `FileIndexSchema`. */
  build(): ResolvedSuiteFile;
}

/** Immutable builder of a {@link SuiteIndex}. Every method returns a new builder. */
export interface SuiteBuilder {
  /** Adds a file. */
  withFile(file: SuiteFileBuilder): SuiteBuilder;
  /** Builds the index, with its files sorted by path as `buildSuiteIndex` leaves them. */
  build(): SuiteIndex;
}

const EMPTY_INDEX: FileIndex = {
  schemaVersion: FILE_INDEX_SCHEMA_VERSION,
  framework: "playwright",
  tests: [],
  locators: [],
  describes: [],
  helpers: [],
  fixtures: [],
  imports: [],
  exports: [],
  helperCalls: [],
};

function rangeOf([first, last]: Lines): IndexedTest["range"] {
  return { start: { line: first, column: 1 }, end: { line: last + 1, column: 1 } };
}

function testOf(titlePath: readonly string[], lines: Lines): IndexedTest {
  return {
    titlePath,
    fullTitle: titlePath.join(" › "),
    isStatic: true,
    range: rangeOf(lines),
    actions: [],
    assertions: [],
    calls: [],
    moduleReads: [],
    moduleWrites: [],
    fileReads: [],
    fileWrites: [],
  };
}

function fileBuilder(path: string, index: FileIndex, isPageObject: boolean): SuiteFileBuilder {
  const withIndex = (patch: Partial<FileIndex>): SuiteFileBuilder =>
    fileBuilder(path, { ...index, ...patch }, isPageObject);
  return Object.freeze({
    withLocator: (selector: string | null, overrides: Partial<IndexedLocator> = {}) => {
      const locator: IndexedLocator = {
        method: "locator",
        framework: "playwright",
        selector,
        level: null,
        location: { line: index.locators.length + 1, column: 1 },
        code: `page.locator(${selector === null ? "selector" : JSON.stringify(selector)})`,
        testTitlePath: null,
        ...overrides,
      };
      return withIndex({ locators: [...index.locators, locator] });
    },
    withTest: (titlePath: readonly string[], lines: Lines) =>
      withIndex({ tests: [...index.tests, testOf(titlePath, lines)] }),
    withDescribe: (titlePath: readonly string[], lines: Lines) =>
      withIndex({ describes: [...index.describes, { titlePath, range: rangeOf(lines) }] }),
    asPageObject: () => fileBuilder(path, index, true),
    build: () => {
      const parsed = FileIndexSchema.parse(index);
      return {
        path,
        index: parsed,
        isPageObject,
        tests: parsed.tests.map((test) => ({ test, helpers: [], hasUnknownCalls: false })),
        calls: [],
        exports: [],
      };
    },
  });
}

/**
 * Starts a builder of an empty Playwright file.
 *
 * @param path - POSIX path relative to the root of the suite.
 * @returns A builder, to pass to {@link SuiteBuilder.withFile}.
 */
export function aSuiteFile(path: string): SuiteFileBuilder {
  return fileBuilder(path, EMPTY_INDEX, false);
}

function suiteBuilder(files: readonly SuiteFileBuilder[]): SuiteBuilder {
  return Object.freeze({
    withFile: (file: SuiteFileBuilder) => suiteBuilder([...files, file]),
    build: () => ({
      files: files
        .map((file) => file.build())
        .toSorted((a, b) => Number(a.path > b.path) - Number(a.path < b.path)),
    }),
  });
}

/**
 * Starts a builder of a suite without files.
 *
 * @returns A builder; call `build()` to get the index.
 */
export function aSuite(): SuiteBuilder {
  return suiteBuilder([]);
}
