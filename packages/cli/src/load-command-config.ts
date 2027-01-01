import { loadConfig } from "@atium/core";
import type { LoadedConfig } from "@atium/core";
import type { CommandContext } from "./command-context.js";

/**
 * Loads the config for a command, with `--config`, `--quiet` and `--verbose`
 * over the environment (18-cli-config.md §26.3).
 *
 * @param context - Working directory, environment and global options.
 * @returns The validated config, the log level and the file used.
 * @throws `AtiumError` `CONFIG_NOT_FOUND` or `CONFIG_INVALID`, as `loadConfig`.
 */
export function loadCommandConfig(context: CommandContext): Promise<LoadedConfig> {
  const { config, logLevel } = context.globals;
  return loadConfig({
    cwd: context.cwd,
    env: context.env,
    flags: {
      ...(config === undefined ? {} : { config }),
      ...(logLevel === undefined ? {} : { logLevel }),
    },
  });
}
