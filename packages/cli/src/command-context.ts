import { createRedactor, createStderrLogger, RedactConfigSchema } from "@atium/core";
import type { EnvVars, Logger, LogStream, Redactor } from "@atium/core";
import { LOG_NAMESPACE } from "./defaults.js";
import type { GlobalOptions } from "./global-options.js";
import type { CliIo, OutputStream } from "./io.js";

/** What a command receives to do its work. */
export interface CommandContext {
  /** Working directory, absolute. */
  readonly cwd: string;
  /** Environment variables. */
  readonly env: EnvVars;
  /** For results only; logs go to `logger`. */
  readonly stdout: OutputStream;
  /** Writes Atium's own diagnostics to stderr. */
  readonly logger: Logger;
  /** The global options given. */
  readonly globals: GlobalOptions;
}

/** What the CLI gives a command when it runs it. */
export interface RunningCommandContext extends CommandContext {
  /** For a command that replaces `logger` once its config is loaded; see {@link createCliLogger}. */
  readonly stderr: LogStream;
}

/**
 * Builds the context of a command. Loaded only once a command runs, so
 * `atium --help` does not load the root of `@atium/core`.
 *
 * @param io - The process streams, working directory and environment.
 * @param globals - The global options given.
 * @returns The context.
 */
export function createCommandContext(io: CliIo, globals: GlobalOptions): RunningCommandContext {
  return {
    cwd: io.cwd,
    env: io.env,
    stdout: io.stdout,
    stderr: io.stderr,
    logger: createCliLogger(io, globals),
    globals,
  };
}

/**
 * Creates the logger of the CLI, on stderr. Before the config is loaded it has
 * the default redaction and the level of `--quiet` or `--verbose`, or `info`
 * without them; a command that loads it passes what it resolved.
 *
 * @param io - stderr and the environment.
 * @param resolved - Where the level comes from: the global options given, if
 * they were parsed, or the loaded config.
 * @param redactor - Applied to every line; by default, {@link createCliRedactor}.
 * @returns The logger.
 */
export function createCliLogger(
  io: Pick<CliIo, "stderr" | "env">,
  resolved?: Pick<GlobalOptions, "logLevel">,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- stub: implemented after the specification tests
  redactor: Redactor = createCliRedactor(),
): Logger {
  const level = resolved?.logLevel;
  return createStderrLogger({
    stream: io.stderr,
    env: io.env,
    redactor: createCliRedactor(),
    namespace: LOG_NAMESPACE,
    ...(level === undefined ? {} : { level }),
  });
}

/**
 * The redactor of the CLI's own output: the default patterns of
 * 20-security-privacy.md §28.1. A command that loads the config builds its own
 * from the `redact` section.
 *
 * @returns A new redactor.
 */
export function createCliRedactor(): Redactor {
  return createRedactor(RedactConfigSchema.parse({}));
}
