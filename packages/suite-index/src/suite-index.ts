import type { ExtractFileIndexOptions } from "./extract-file-index.js";
import type {
  FileIndex,
  IndexedExport,
  IndexedHelper,
  IndexedHelperCall,
  IndexedTest,
} from "./file-index.js";

/** An indexed file. */
export interface SuiteFile {
  /** POSIX path relative to the root, without symlinks. */
  readonly path: string;
  /** What the cross-file rules need from the file. */
  readonly index: FileIndex;
  /** Whether its `pageObjectDirs` cover it; absent means they do not. */
  readonly isPageObject?: boolean;
}

/** A helper and the file that declares it. */
export interface HelperRef {
  /** Path of the file, as in {@link SuiteFile}. */
  readonly file: string;
  /** The entry of the `helpers` of that file. */
  readonly helper: IndexedHelper;
}

/** A call to a helper and the definition it goes to. */
export interface ResolvedCall {
  /** The entry of the `helperCalls` of the file. */
  readonly call: IndexedHelperCall;
  /** The helper, or `null` when it is unknown. */
  readonly helper: HelperRef | null;
}

/** A helper a test reaches. */
export interface ReachedHelper extends HelperRef {
  /** Calls between the test and the helper: 1 when the test calls it. */
  readonly level: number;
}

/** A test and the helpers it reaches. */
export interface SuiteTest {
  /** The entry of the `tests` of the file. */
  readonly test: IndexedTest;
  /** The helpers up to `HELPER_LEVELS` calls away, once each, the closest first. */
  readonly helpers: readonly ReachedHelper[];
  /** Whether the test or a helper whose calls are followed calls an unknown helper. */
  readonly hasUnknownCalls: boolean;
}

/** A use of an export from another file. */
export interface ExportReference {
  /** Path of the file that uses it, as in {@link SuiteFile}. */
  readonly file: string;
  /** Whether that file imports it or exports it again. */
  readonly kind: "import" | "re-export";
  /** Whether it uses only its type. */
  readonly typeOnly: boolean;
}

/** An export and its uses. */
export interface SuiteExport {
  /** The entry of the `exports` of the file. */
  readonly export: IndexedExport;
  /** Its uses, by file: the imports of each one before its re-exports. */
  readonly references: readonly ExportReference[];
}

/** A file of a {@link SuiteIndex} with what the other files tell about it. */
export interface ResolvedSuiteFile extends SuiteFile {
  /** Its tests, in source order. */
  readonly tests: readonly SuiteTest[];
  /** Its calls to helpers, in source order. */
  readonly calls: readonly ResolvedCall[];
  /** Its exports, in source order. */
  readonly exports: readonly SuiteExport[];
}

/** The index of a whole test suite (03-linter.md §11.4). */
export interface SuiteIndex {
  /** The indexed files, once each, sorted by path in code-unit order. */
  readonly files: readonly ResolvedSuiteFile[];
}

/**
 * The `settings.atium` of a file, or `undefined` to leave the file out of the
 * index, as ESLint answers for a file it ignores.
 */
export type FileSettings =
  | (ExtractFileIndexOptions & {
      /**
       * `settings.atium.pageObjectDirs`: globs, relative to the root, of the
       * Page Object code. Without it, no file is Page Object code.
       */
      readonly pageObjectDirs?: readonly string[] | undefined;
    })
  | undefined;

/**
 * Gives the settings of a file.
 *
 * @param file - POSIX path relative to the root.
 * @returns The settings, or `undefined` to leave the file out.
 */
export type SettingsOf = (file: string) => FileSettings | Promise<FileSettings>;
