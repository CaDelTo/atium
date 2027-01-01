/** Characters before the location in the title line of a finding. Design 03-linter.md §11.2. */
export const LOCATION_COLUMN = 50;

/** Rules whose node is a secret, so their findings never show a snippet. Design 03-linter.md §11.2. */
export const RULES_WITHOUT_SNIPPET: readonly string[] = ["E2E012"];
