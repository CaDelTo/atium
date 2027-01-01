# Presets

`@atium/eslint-plugin` ships two presets for ESLint 9 flat configs:

- `recommended`: the Atium rules with few false positives.
- `strict`: every Atium rule.

Both also turn on the relevant rules of [eslint-plugin-playwright](https://github.com/mskelton/eslint-plugin-playwright) and [eslint-plugin-cypress](https://github.com/cypress-io/eslint-plugin-cypress), which are installed with the package, and parse TypeScript with `@typescript-eslint/parser`.

## Usage

Each preset is an array, so spread it:

```js
import atium from "@atium/eslint-plugin";

export default [...atium.configs.recommended];
```

ESLint's `defineConfig` (ESLint 9.22 or later) also takes it without the spread, and can limit it to the directory of your end-to-end tests:

```js
import atium from "@atium/eslint-plugin";
import { defineConfig } from "eslint/config";

export default defineConfig([{ files: ["e2e/**"], extends: [atium.configs.recommended] }]);
```

## Files

| Block      | Files                                                                            |
| ---------- | -------------------------------------------------------------------------------- |
| Cypress    | `**/*.cy.*` and everything inside a `cypress/` directory                         |
| Playwright | every other `js`, `jsx`, `mjs`, `cjs`, `ts`, `tsx`, `mts` and `cts` file          |

The Playwright block is the fallback so that it covers Page Objects and helpers. That has two known limits:

- **Cypress suites with another layout.** Specs such as `e2e/login.spec.js` get the Playwright block, where `recommended` does not report `it.only`. Turn the Atium rule back on for them:

  ```js
  export default [
    ...atium.configs.recommended,
    {
      files: ["e2e/**"],
      rules: { "atium/no-focused-test": "error", "playwright/no-focused-test": "off" },
    },
  ];
  ```

- **Unit tests with jest-dom.** `playwright/missing-playwright-await` reports `expect(element).toBeVisible()`, which is synchronous in jest-dom. Limit the preset to your end-to-end tests with `files` and `extends`, as above.

## Atium rules

| Code | ESLint name | Level | `recommended` | `strict` |
| ---- | ----------- | ----- | ------------- | -------- |
| [E2E001](e2e001.md) | `atium/no-hard-wait` | `warn` | yes | yes |
| [E2E002](e2e002.md) | `atium/no-fragile-css-selector` | `warn` | yes | yes |
| [E2E003](e2e003.md) | `atium/no-positional-xpath` | `warn` | yes | yes |
| [E2E004](e2e004.md) | `atium/no-positional-locator` | `warn` | no | yes |
| [E2E005](e2e005.md) | `atium/max-test-size` | `warn` | no | yes |
| [E2E006](e2e006.md) | `atium/require-assertion` | `warn` | yes | yes |
| [E2E009](e2e009.md) | `atium/prefer-web-first-assertion` | `warn` | yes | yes |
| [E2E010](e2e010.md) | `atium/no-focused-test` | `error` | Cypress files only | yes |
| [E2E012](e2e012.md) | `atium/no-hardcoded-secret` | `error` | yes | yes |

## External rules

Both presets turn them on, at the level of the plugin's own recommended config.

| Framework  | Rule                                  | Level   |
| ---------- | ------------------------------------- | ------- |
| Playwright | `playwright/missing-playwright-await` | `error` |
| Playwright | `playwright/no-element-handle`        | `warn`  |
| Playwright | `playwright/no-eval`                  | `warn`  |
| Playwright | `playwright/no-force-option`          | `warn`  |
| Playwright | `playwright/no-networkidle`           | `error` |
| Playwright | `playwright/no-page-pause`            | `warn`  |
| Playwright | `playwright/no-unsafe-references`     | `error` |
| Playwright | `playwright/no-unused-locators`       | `error` |
| Playwright | `playwright/no-wait-for-navigation`   | `error` |
| Playwright | `playwright/no-wait-for-selector`     | `warn`  |
| Playwright | `playwright/valid-expect-in-promise`  | `error` |
| Cypress    | `cypress/no-assigning-return-values`  | `error` |
| Cypress    | `cypress/no-async-tests`              | `error` |
| Cypress    | `cypress/unsafe-to-chain-command`     | `error` |

## Equivalent rules

An external rule is equivalent to an Atium rule when both report the same cases in practice. Only one of the two is on, so nothing is reported twice: the external one in `recommended`, the Atium one in `strict`.

| Atium rule                        | Framework  | External rule                | Level   |
| --------------------------------- | ---------- | ---------------------------- | ------- |
| E2E010 (`atium/no-focused-test`)  | Playwright | `playwright/no-focused-test` | `error` |

A preset leaves the other rule out instead of setting it to `"off"`, so use one preset, not both, and do not add the recommended config of eslint-plugin-playwright to `strict`: a forgotten `.only` would be reported twice.

## External rules left out

These overlap with an Atium rule without being equivalent: they miss cases it reports, or report others it leaves out on purpose. No preset turns them on, and turning them on yourself reports some cases twice.

| Atium rule | External rules                                                               |
| ---------- | ---------------------------------------------------------------------------- |
| E2E001     | `playwright/no-wait-for-timeout`, `cypress/no-unnecessary-waiting`            |
| E2E002     | `playwright/no-raw-locators`, `cypress/require-data-selectors`                |
| E2E003     | `cypress/no-xpath`                                                           |
| E2E004     | `playwright/no-nth-methods`                                                  |
| E2E006     | `playwright/expect-expect`                                                   |
| E2E009     | `playwright/prefer-web-first-assertions`, `playwright/prefer-to-have-count`   |

## Troubleshooting

The presets do not declare globals. If you also use `no-undef`, as in `@eslint/js`, add `cypress.configs.globals` from eslint-plugin-cypress for `cy` and `Cypress`.

If another config sets its own parser, put the preset before it: the last parser wins.

`Cannot redefine plugin "playwright"` (or `"cypress"`) means that your config registers another copy of that plugin for the same files. Install a version within the range of `@atium/eslint-plugin` so that your package manager shares one copy.
