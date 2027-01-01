# @atium/eslint-plugin

ESLint plugin of Atium: per-file rules that catch problems in Playwright and
Cypress test suites, such as fixed waits or fragile selectors, in the editor
and in CI.

> Atium is a provisional codename and this package is not published to npm yet.
> Its rules so far are `atium/no-hard-wait` (E2E001), `atium/no-fragile-css-selector`
> (E2E002), `atium/no-positional-xpath` (E2E003), `atium/no-positional-locator` (E2E004), `atium/max-test-size` (E2E005), `atium/require-assertion` (E2E006), `atium/prefer-web-first-assertion` (E2E009), `atium/no-focused-test` (E2E010) and `atium/no-hardcoded-secret` (E2E012); the rest arrive with the next tasks of the V1 phase. Each rule has a page in [`docs/rules/`](../../docs/rules/).

## Installation

Not published yet. Inside this repository, build it with:

```sh
pnpm --filter @atium/eslint-plugin build
```

Requires Node.js 22 or later and ESLint 9 with a flat config
(`eslint.config.*`). The legacy `.eslintrc` format is not supported.

## Usage

Extend a preset in `eslint.config.js`:

```js
import atium from "@atium/eslint-plugin";

export default [...atium.configs.recommended];
```

`recommended` has the rules with few false positives and `strict` has all of
them. Both include the relevant rules of eslint-plugin-playwright and
eslint-plugin-cypress, and parse TypeScript. Each preset is an array: spread it,
or pass it to ESLint's `defineConfig` (ESLint 9.22 or later), which can also
limit it to your end-to-end tests:

```js
import atium from "@atium/eslint-plugin";
import { defineConfig } from "eslint/config";

export default defineConfig([{ files: ["e2e/**"], extends: [atium.configs.recommended] }]);
```

Do that if the repository has unit tests with jest-dom: there,
`playwright/missing-playwright-await` reports correct assertions. Files that are
not `*.cy.*` or inside `cypress/` are linted as Playwright, where `recommended`
does not report `it.only`. For Cypress specs elsewhere, add after the preset:

```js
{ files: ["e2e/**"], rules: { "atium/no-focused-test": "error", "playwright/no-focused-test": "off" } }
```

`Cannot redefine plugin "playwright"` (or `"cypress"`) means that another copy
of that plugin is registered for the same files: install a version in the range
of this package, so that both share one copy. Put the preset before any config
that sets its own parser.

[Presets](../../docs/rules/presets.md) lists the rules, levels and files of each
preset.

To turn on single rules instead, register the plugin yourself:

```js
export default [{ plugins: { atium }, rules: { "atium/no-hard-wait": "warn" } }];
```

From a CommonJS config, `require("@atium/eslint-plugin")` returns the same
object.

## Configuration

Options shared by several rules go in `settings.atium`:

```js
export default [
  ...atium.configs.recommended,
  {
    settings: {
      atium: {
        framework: "playwright",
        pageObjectDirs: ["tests/pages/**"],
        assertFunctionNames: ["expectToast", "verify*"],
        i18n: true,
      },
    },
  },
];
```

| Key                   | Default                    | Meaning                                                                       |
| --------------------- | -------------------------- | ----------------------------------------------------------------------------- |
| `framework`           | detected from each file's imports | `"playwright"` or `"cypress"`                                         |
| `pageObjectDirs`      | `[]`                       | Globs of the Page Object code, where selectors are allowed                    |
| `assertFunctionNames` | `[]`                       | Helpers that count as an assertion, by function or method name; `*` is the only wildcard, as in `verify*` |
| `i18n`                | `false`                    | Penalize selectors by visible text, because they change with the language    |

`pageObjectDirs` globs are matched against the path of each file relative to
the directory ESLint runs from: `*` does not cross `/`, matching is
case-sensitive, a leading `./` is ignored, a path without wildcards
(`tests/pages`) covers everything inside it, `.` covers the whole directory,
names that start with a dot match too, and negated globs (`!tests/x`) are
ignored.

Without `framework`, a file counts as Playwright when it imports
`@playwright/test` or `playwright/test`, and as Cypress when it imports
`cypress`; subpaths such as `cypress/react` count too. A file that imports
neither, or both, has no framework. Cypress specs usually import nothing, and
Playwright specs often import `test` from a fixtures file, so set `framework`
for rules that depend on it.

When an Atium rule runs, an unknown key or a value of the wrong type stops
ESLint with a `CONFIG_INVALID` error that names the key, so a typo does not go
unnoticed.

## Internal entry: `@atium/eslint-plugin/syntax`

Pure helpers over the typescript-eslint AST that recognize the framework,
tests and their `titlePath`, actions, assertions, locators and fixed waits.
The rules, `@atium/suite-index` and the analyzers share them. This entry is
internal, not public API, and never loads ESLint. The recognized names are in
`src/defaults.ts` and in section 11.3.1 of the linter design.

## Documentation

Every rule has a page in [`docs/rules/`](../../docs/rules/), linked from the
`meta.docs.url` of the rule. See the
[linter design](../../docs/design/03-linter.md) for the full picture.
