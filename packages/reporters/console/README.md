# @atium/reporter-console

Console reporter for Atium: shows the new findings of a report as text,
grouped by file, with a summary by severity.

> Atium is a provisional codename and this package is not published to npm yet.

## Installation

Not published yet. Inside this repository, add it as a workspace dependency:

```json
{
  "dependencies": {
    "@atium/reporter-console": "workspace:*"
  }
}
```

Requires Node.js 22 or later. The package ships both ESM and CommonJS builds
with type declarations.

## Usage

```ts
import { createRedactor, createReport } from "@atium/core";
import { createConsoleReporter } from "@atium/reporter-console";

const report = createReport({ toolVersion, findings, rules, skipped });
const reporter = createConsoleReporter({
  env: process.env,
  isTTY: process.stdout.isTTY === true,
  redactor: createRedactor(config.redact),
});
process.stdout.write(await reporter.render(report));
```

`render` returns the text and writes nothing. Findings already in the baseline
are only counted, and skipped analyzers are listed at the end.

## Configuration

| Option | Meaning |
|---|---|
| `env` | Environment to read `NO_COLOR` from. |
| `isTTY` | Whether the output is a terminal. Colors need it and an unset or empty `NO_COLOR`. |
| `redactor` | Removes secrets from the snippets. |
| `readSnippet` | Optional. Returns the code a finding is about; only its first line is shown. Never called for `E2E012`, whose code is the secret. If it throws, `render` rejects. |

Messages and suggestions are shown as the rules wrote them, with control
characters escaped but without redaction.

## Documentation

See [03-linter.md §11.2](../../../docs/design/03-linter.md#112-formato-de-un-hallazgo)
for the format.
