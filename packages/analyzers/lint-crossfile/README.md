# @atium/analyzer-lint-crossfile

Lint rules that need to see a whole Playwright or Cypress test suite, which
ESLint cannot check one file at a time. It is an Atium analyzer: it reads the
index of `@atium/suite-index` and returns Findings.

> Atium is a provisional codename and this package is not published to npm yet.

| Rule                                 | Reports                                         | Default |
| ------------------------------------ | ----------------------------------------------- | ------- |
| [E2E007](../../../docs/rules/e2e007.md) | The same selector in several files outside Page Objects | on      |

`atium lint` does not run it yet; that arrives with the next changes of the V1
phase.

## Installation

Not published yet. Inside this repository, add it as `workspace:*`.
Requires Node.js 22 or later.

## Usage

```ts
import { createLintCrossfileAnalyzer } from "@atium/analyzer-lint-crossfile";
import { runAnalyzers, systemScheduler } from "@atium/core";

// `index` comes from `buildSuiteIndex` of `@atium/suite-index`.
const { findings } = await runAnalyzers([createLintCrossfileAnalyzer({ index })], {
  configs: config.analyzers,
  project: { root },
  logger,
  scheduler: systemScheduler,
});
```

## Configuration

In `atium.config`:

```ts
analyzers: {
  "lint-crossfile": {
    rules: { E2E007: "on" }, // "on" or "off"
    options: { E2E007: { minFiles: 3 } }, // an integer, at least 2
  },
}
```

Those are the defaults. An unknown key or rule code is an error.

## Documentation

See [03-linter.md §11.4](../../../docs/design/03-linter.md#114-reglas-cross-file)
for the design of the rules.
