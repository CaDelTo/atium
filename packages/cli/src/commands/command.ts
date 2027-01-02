import type { Command } from "commander";
import type { RunningCommandContext } from "../command-context.js";
import type { ExitCode } from "../exit-codes.js";

/**
 * A command of the CLI. Its definition is loaded with the program, so it
 * must not import heavy dependencies: `run` imports its implementation with
 * `await import(...)` (05-performance.md, "Arranque del CLI").
 */
export interface CliCommand {
  /** Name typed after `atium`. */
  readonly name: string;
  /** One line for `atium --help`, from `messages.ts`. */
  readonly description: string;
  /** Declares the command's own options and arguments. */
  readonly configure?: (command: Command) => void;
  /**
   * Does the work. Results go to `context.stdout`; anything thrown is turned
   * into an exit code by the CLI (18-cli-config.md §26.2).
   *
   * @param context - Working directory, streams, logger and global options.
   * @param options - The command's own option values, as Commander parsed them.
   * @param args - The positional arguments, such as the paths of `atium lint`.
   * @returns The exit code, or nothing to exit with 0.
   */
  readonly run: (
    context: RunningCommandContext,
    options: Readonly<Record<string, unknown>>,
    args: readonly string[],
    // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- most commands return nothing
  ) => Promise<ExitCode | void>;
}
