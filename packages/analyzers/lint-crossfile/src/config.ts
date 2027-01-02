import { z } from "zod";
import {
  REPEATED_SELECTOR_DEFAULTS,
  REPEATED_SELECTOR_LOWEST_MIN_FILES,
  RULE_SWITCH_DEFAULTS,
} from "./defaults.js";

const RuleSwitchSchema = z.enum(["on", "off"]);

/** Options of E2E007. */
const RepeatedSelectorOptionsSchema = z.strictObject({
  /** A selector in this many files or more is reported. */
  minFiles: z
    .int()
    .min(REPEATED_SELECTOR_LOWEST_MIN_FILES)
    .default(REPEATED_SELECTOR_DEFAULTS.minFiles),
});

/**
 * Schema of `analyzers["lint-crossfile"]` (03-linter.md §11.10). Strict, so a
 * misspelled key is an error, and so is the code of a rule that does not exist.
 */
export const LintCrossfileConfigSchema = z.strictObject({
  /** Which rules run, by rule code. */
  rules: z
    .strictObject({ E2E007: RuleSwitchSchema.default(RULE_SWITCH_DEFAULTS.E2E007) })
    .prefault({}),
  /** The options of each rule that has them, by rule code. */
  options: z.strictObject({ E2E007: RepeatedSelectorOptionsSchema.prefault({}) }).prefault({}),
});

/** `analyzers["lint-crossfile"]` after validation, with the defaults applied. */
export type LintCrossfileConfig = z.output<typeof LintCrossfileConfigSchema>;

/** Code of a rule of the analyzer. */
export type CrossfileRuleCode = keyof LintCrossfileConfig["rules"];
