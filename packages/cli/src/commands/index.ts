import type { CliCommand } from "./command.js";
import { doctorCommand } from "./doctor.js";
import { initCommand } from "./init.js";
import { lintCommand } from "./lint.js";

/** Every command of the CLI, in the order `atium --help` lists them. */
export const COMMANDS: readonly CliCommand[] = Object.freeze([
  initCommand,
  doctorCommand,
  lintCommand,
]);
