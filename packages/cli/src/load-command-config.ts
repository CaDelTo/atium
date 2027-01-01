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
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- stub: implemented after the specification tests
export function loadCommandConfig(context: CommandContext): Promise<LoadedConfig> {
  return Promise.reject(new Error("not implemented"));
}
