import { HELP } from "../messages.js";
import type { CliCommand } from "./command.js";

/** `atium lint`: reports the problems of the tests, file by file (03-linter.md §11.10). */
export const lintCommand: CliCommand = {
  name: "lint",
  description: HELP.lint.description,
  configure: (command) => {
    command.argument("[paths...]", HELP.lint.paths);
  },
  run: async (context, _options, paths) => {
    const { runLint } = await import("../lint/run-lint.js");
    return runLint(context, paths);
  },
};
