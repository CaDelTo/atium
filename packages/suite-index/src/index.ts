/**
 * Cross-file index of a test suite (03-linter.md §11.4, ADR-0005): what the
 * cross-file rules of `atium lint` need from each file.
 *
 * Internal: only Atium's own packages use it.
 *
 * @packageDocumentation
 */
export { buildSuiteIndex } from "./build-suite-index.js";
export type { BuildSuiteIndexOptions } from "./build-suite-index.js";
export { extractFileIndex } from "./extract-file-index.js";
export type { ExtractFileIndexOptions } from "./extract-file-index.js";
export { FILE_INDEX_SCHEMA_VERSION, FileIndexSchema } from "./file-index.js";
export type {
  FileIndex,
  IndexedDescribe,
  IndexedExport,
  IndexedFixture,
  IndexedHelper,
  IndexedHelperCall,
  IndexedImport,
  IndexedLocator,
  IndexedTest,
} from "./file-index.js";
export type {
  ExportReference,
  FileSettings,
  HelperRef,
  ReachedHelper,
  ResolvedCall,
  ResolvedSuiteFile,
  SettingsOf,
  SuiteExport,
  SuiteFile,
  SuiteIndex,
  SuiteTest,
} from "./suite-index.js";
export { titlePathAt } from "./title-path-at.js";
