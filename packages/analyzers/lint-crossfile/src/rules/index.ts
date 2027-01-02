import type { CrossfileRule } from "../crossfile-rule.js";
import { repeatedSelector } from "./repeated-selector.js";

/** Every cross-file rule, in the order they run. */
export const rules: readonly CrossfileRule[] = [repeatedSelector];
