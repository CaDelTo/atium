import { isGetByMethod } from "@atium/eslint-plugin/syntax";
import type { IndexedLocator } from "@atium/suite-index";
import type { CrossfileRule } from "../crossfile-rule.js";

/** Code of the rule that reports repeated selectors (03-linter.md §11.4, E2E007). */
export const RULE_REPEATED_SELECTOR = "E2E007";

/** Whether the query has a selector that counts (decided in #72). */
function hasSelector({ method, framework, selector }: IndexedLocator): boolean {
  // The argument of a `getBy*` is a role, a text or a test id; `cy.get("@user")` is an alias.
  const isAlias = framework === "cypress" && selector?.startsWith("@") === true;
  return selector !== null && !isAlias && !isGetByMethod(method);
}

/**
 * E2E007: reports every use of a selector that `minFiles` or more files repeat
 * outside Page Objects (03-linter.md §11.4).
 */
export const repeatedSelector: CrossfileRule = {
  code: RULE_REPEATED_SELECTOR,
  severity: "warning",
  category: "selectors",
  confidence: "high",
  source: "rule",
  check: (index, { options }) => {
    const { minFiles } = options[RULE_REPEATED_SELECTOR];
    const filesOf = new Map<string | null, Set<string>>();
    const uses = index.files
      .filter((file) => file.isPageObject !== true)
      .flatMap((file) =>
        file.index.locators.filter(hasSelector).map(({ selector, location, code }) => {
          // Shared by every use of the selector: complete once all of them are read.
          const files = filesOf.get(selector) ?? new Set<string>();
          filesOf.set(selector, files.add(file.path));
          return { file, location, code, files };
        }),
      );
    return uses
      .filter(({ files }) => files.size >= minFiles)
      .map(({ files, ...use }) => ({
        ...use,
        message: `This selector is repeated in ${String(files.size)} files outside Page Objects (${String(minFiles)} or more are reported), so a change to the page means editing all of them. Move it to a Page Object or a shared helper.`,
      }));
  },
};
