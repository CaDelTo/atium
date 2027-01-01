# @atium/reporter-sarif

SARIF reporter for Atium: renders the report of an analysis as
[SARIF 2.1.0](https://docs.oasis-open.org/sarif/sarif/v2.1.0/sarif-v2.1.0.html),
the format GitHub code scanning reads to annotate pull requests.

> Atium is a provisional codename and this package is not published to npm yet.

## Installation

Not published yet. Inside this repository, add it as a workspace dependency:

```json
{
  "dependencies": {
    "@atium/reporter-sarif": "workspace:*"
  }
}
```

Requires Node.js 22 or later. The package ships both ESM and CommonJS builds
with type declarations.

## Usage

```ts
import { createReport } from "@atium/core";
import { createSarifReporter } from "@atium/reporter-sarif";

const report = createReport({ toolVersion, findings, rules, skipped });
const sarif = await createSarifReporter().render(report);
```

`render` returns the text and writes no files. The same report always gives
the same bytes.

What the SARIF does not keep from the report:

- **Findings without `location` are left out**, because GitHub requires a
  location in every result. Use `@atium/reporter-json` to get every finding.
- A finding without `line` points to the whole file.
- Suggestions, evidence, owners, test ids and skipped analyzers.

Severities `error`, `warning` and `info` become the levels `error`, `warning`
and `note`. The fingerprint of each finding is in
`partialFingerprints["findingFingerprint/v1"]`. Paths are relative to
`%SRCROOT%`, the root of the repository.

## Configuration

None.

## Documentation

See [03-linter.md §11.6](../../../docs/design/03-linter.md#116-salidas) for the
full mapping.
