import { writeFile } from "node:fs/promises";
import * as path from "node:path";
import type { LoadedConfig, Redactor } from "@atium/core";
import { describe, expect, it } from "vitest";
import { fakeRun } from "../test/fake-io.js";
import { useTempDir } from "../test/temp-dir.js";
import { createCliLogger, createCliRedactor } from "./command-context.js";
import type { CliCommand } from "./commands/command.js";
import { loadCommandConfig } from "./load-command-config.js";
import { run } from "./run.js";

function probe(action: CliCommand["run"]): CliCommand {
  return {
    name: "probe",
    description: "test command",
    configure: (command) => {
      command.argument("[paths...]");
    },
    run: action,
  };
}

describe("the result of a command", () => {
  it("is the exit code of the CLI when the command returns one", async () => {
    const options = fakeRun(["probe"], { commands: [probe(() => Promise.resolve(1))] });

    expect(await run(options)).toBe(1);
  });

  it("is 0 when the command returns nothing", async () => {
    const options = fakeRun(["probe"], { commands: [probe(() => Promise.resolve())] });

    expect(await run(options)).toBe(0);
  });
});

describe("the positional arguments of a command", () => {
  it.each([
    ["in the order given", ["tests/b.spec.ts", "tests/a.spec.ts"]],
    ["as an empty list when there are none", []],
  ])("reach it %s", async (_case, paths) => {
    const received: (readonly string[])[] = [];
    const command = probe((_context, _options, args) => {
      received.push(args);
      return Promise.resolve();
    });

    await run(fakeRun(["probe", ...paths], { commands: [command] }));

    expect(received).toEqual([paths]);
  });

  it.each([
    [
      "without the options mixed in",
      ["a.spec.ts", "--format", "json", "b.spec.ts", "--quiet", "c.spec.ts"],
      ["a.spec.ts", "b.spec.ts", "c.spec.ts"],
    ],
    ["when they start with a dash after --", ["--", "-draft.spec.ts"], ["-draft.spec.ts"]],
  ])("reach it %s", async (_case, argv, paths) => {
    const received: (readonly string[])[] = [];
    const command: CliCommand = {
      ...probe((_context, _options, args) => {
        received.push(args);
        return Promise.resolve();
      }),
      configure: (definition) => {
        definition.argument("[paths...]").option("--format <format>");
      },
    };

    await run(fakeRun(["probe", ...argv], { commands: [command] }));

    expect(received).toEqual([paths]);
  });
});

describe("createCliLogger with what a command resolved", () => {
  it("logs down to the level given", async () => {
    const command = probe((context) => {
      const logger = createCliLogger(context, { logLevel: "warn" });
      logger.info("hidden");
      logger.warn("shown");
      return Promise.resolve();
    });
    const options = fakeRun(["probe"], { commands: [command] });

    await run(options);

    expect(options.stderr.text).toBe("atium:cli warn shown\n");
  });

  it("applies the redactor given", async () => {
    const redactor: Redactor = {
      ...createCliRedactor(),
      redact: (text) => text.replaceAll("tenant-42", "[REDACTED]"),
    };
    const command = probe((context) => {
      createCliLogger(context, {}, redactor).info("linting tenant-42");
      return Promise.resolve();
    });
    const options = fakeRun(["probe"], { commands: [command] });

    await run(options);

    expect(options.stderr.text).toBe("atium:cli info linting [REDACTED]\n");
  });
});

describe("loadCommandConfig", () => {
  const workDir = useTempDir("atium-command-config-");

  /** A command that keeps the config it loads. */
  function configLoader(): { command: CliCommand; loaded: LoadedConfig[] } {
    const loaded: LoadedConfig[] = [];
    const command = probe(async (context) => {
      loaded.push(await loadCommandConfig(context));
    });
    return { command, loaded };
  }

  it("loads the file named by --config", async () => {
    const cwd = workDir();
    await writeFile(path.join(cwd, "custom.json"), JSON.stringify({ adapters: ["cypress"] }));
    const { command, loaded } = configLoader();

    await run(fakeRun(["probe", "--config", "custom.json"], { cwd, commands: [command] }));

    expect(loaded).toMatchObject([
      { config: { adapters: ["cypress"] }, configPath: path.join(cwd, "custom.json") },
    ]);
  });

  it.each([
    ["ATIUM_LOG_LEVEL without a flag", [], "warn"],
    ["--quiet over ATIUM_LOG_LEVEL", ["--quiet"], "error"],
    ["--verbose over ATIUM_LOG_LEVEL", ["--verbose"], "debug"],
  ])("takes the log level from %s", async (_case, flags, expected) => {
    const { command, loaded } = configLoader();
    const options = fakeRun(["probe", ...flags], {
      cwd: workDir(),
      env: { ATIUM_LOG_LEVEL: "warn" },
      commands: [command],
    });

    await run(options);

    expect(loaded).toMatchObject([{ logLevel: expected }]);
  });
});
