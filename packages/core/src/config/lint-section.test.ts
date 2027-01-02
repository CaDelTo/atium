import { describe, expect, it } from "vitest";
import type { AtiumError } from "../errors.js";
import { thrownAtiumError } from "../testing/thrown-error.js";
import { resolveConfig } from "./resolve-config.js";
import type { ConfigFileContent, ResolvedConfig } from "./resolve-config.js";

function fileWithLint(lint: unknown): ConfigFileContent {
  return { source: '"atium.config.ts"', value: { lint } };
}

function resolveLint(lint: unknown): ResolvedConfig {
  return resolveConfig(fileWithLint(lint), {}, {});
}

function invalidLintError(lint: unknown): AtiumError {
  return thrownAtiumError(() => resolveLint(lint));
}

// Expected values: 18-cli-config.md §26.3 and 03-linter.md §11.10.
describe("the lint section of the config", () => {
  it("includes the whole working directory and excludes nothing without a config file", () => {
    const { config } = resolveConfig(undefined, {}, {});

    expect(config).toMatchObject({ lint: { include: ["."], exclude: [] } });
  });

  it.each([
    ["exclude", { include: ["tests"] }, { include: ["tests"], exclude: [] }],
    [
      "include",
      { exclude: ["tests/fixtures/**"] },
      { include: ["."], exclude: ["tests/fixtures/**"] },
    ],
  ])("fills an omitted %s with its default", (_omitted, given, expected) => {
    const { config } = resolveLint(given);

    expect(config).toMatchObject({ lint: expected });
  });

  it("rejects an unknown key and suggests the closest one", () => {
    const error = invalidLintError({ inclde: ["tests"] });

    expect(error.code).toBe("CONFIG_INVALID");
    expect(error.message).toBe(
      'Invalid config in "atium.config.ts": Unknown key "inclde" in "lint".',
    );
    expect(error.hint).toBe('Did you mean "include"?');
  });

  it("rejects an empty include", () => {
    const error = invalidLintError({ include: [] });

    expect(error.code).toBe("CONFIG_INVALID");
    expect(error.message).toMatch(/^Invalid config in "atium\.config\.ts": "lint\.include": /);
  });

  it.each(["include", "exclude"])("rejects an empty string in %s", (key) => {
    const error = invalidLintError({ [key]: ["tests", ""] });

    expect(error.code).toBe("CONFIG_INVALID");
    expect(error.message).toContain(`"lint.${key}`);
  });

  it("accepts an empty exclude", () => {
    const { config } = resolveLint({ include: ["tests"], exclude: [] });

    expect(config).toMatchObject({ lint: { include: ["tests"], exclude: [] } });
  });
});
