import atium from "@atium/eslint-plugin";
import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { LINT } from "../messages.js";
import { readRuleCatalog } from "./rule-catalog.js";

const values = (severity: string, category: string, confidence: string) => ({
  severity,
  category,
  confidence,
  source: "rule",
});

// The per-file rules of the catalogue in 03-linter.md §11.8.
const ROWS = [
  ["E2E001", "no-hard-wait", values("warning", "reliability", "high")],
  ["E2E002", "no-fragile-css-selector", values("warning", "selectors", "medium")],
  ["E2E003", "no-positional-xpath", values("warning", "selectors", "high")],
  ["E2E004", "no-positional-locator", values("warning", "selectors", "medium")],
  ["E2E005", "max-test-size", values("info", "maintainability", "high")],
  ["E2E006", "require-assertion", values("warning", "assertions", "medium")],
  ["E2E009", "prefer-web-first-assertion", values("warning", "assertions", "high")],
  ["E2E010", "no-focused-test", values("error", "reliability", "high")],
  ["E2E012", "no-hardcoded-secret", values("error", "maintainability", "medium")],
] as const;

describe("readRuleCatalog", () => {
  it.each(ROWS)("reads %s as atium/%s", (code, name, expected) => {
    const { byEslintName } = readRuleCatalog(atium.rules);

    expect(byEslintName.get(`atium/${name}`)).toEqual({ code, ...expected });
  });

  it("gives a titled descriptor to those nine rules and no other", () => {
    const { descriptors } = readRuleCatalog(atium.rules);

    const titles = descriptors.map((rule) => [rule.id, rule.name, rule.shortDescription]);
    const expected = ROWS.map(([code, name]) => [code, name, LINT.titles[code]]);
    expect(new Set(titles)).toEqual(new Set(expected));
  });

  it("maps playwright/no-focused-test to the rule it is equivalent to", () => {
    const { byEslintName } = readRuleCatalog(atium.rules);

    expect(byEslintName.get("playwright/no-focused-test")).toMatchObject({ code: "E2E010" });
    expect(byEslintName.size).toBe(ROWS.length + 1);
  });

  it("throws a ZodError for a rule without a valid entry", () => {
    const rules = { "no-hard-wait": { meta: { docs: { code: "E2E001" } } } };

    expect(() => readRuleCatalog(rules)).toThrow(ZodError);
  });
});
