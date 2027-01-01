import type { FindingSeverity } from "@atium/core";

/** SARIF `level` of each severity (03-linter.md §11.6). */
export const SEVERITY_LEVELS = {
  error: "error",
  warning: "warning",
  info: "note",
} as const satisfies Record<FindingSeverity, string>;

/** Name of the finding's fingerprint in `partialFingerprints` (03-linter.md §11.6). */
export const FINGERPRINT_KEY = "findingFingerprint/v1";

/** `uriBaseId` of every path: the root of the repository (03-linter.md §11.6). */
export const URI_BASE_ID = "%SRCROOT%";
