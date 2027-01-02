/**
 * Whether each rule runs when the config does not say so, by rule code.
 *
 * Source: 03-linter.md §11.8 ("activa" or "desactivada").
 */
export const RULE_SWITCH_DEFAULTS = Object.freeze({ E2E007: "on" } as const);

/**
 * Options of E2E007. `minFiles`: a selector in this many files or more,
 * outside Page Objects, is reported.
 *
 * Source: 03-linter.md §11.4.
 */
export const REPEATED_SELECTOR_DEFAULTS = Object.freeze({ minFiles: 3 });

/**
 * Lowest `minFiles` the config accepts: with 1, every selector would count as
 * repeated.
 *
 * Source: 03-linter.md §11.4 (decided in #72).
 */
export const REPEATED_SELECTOR_LOWEST_MIN_FILES = 2;
