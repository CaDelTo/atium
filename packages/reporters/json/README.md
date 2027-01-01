# @atium/reporter-json

JSON reporter for Atium: renders the report of an analysis as JSON, for
integrations and scripts. The output matches the versioned schema that
`@atium/core` ships in `schemas/report.v1.json`.

> Atium is a provisional codename and this package is not published to npm yet.

## Installation

Not published yet. Inside this repository, add it as a workspace dependency:

```json
{
  "dependencies": {
    "@atium/reporter-json": "workspace:*"
  }
}
```

Requires Node.js 22 or later. The package ships both ESM and CommonJS builds
with type declarations.

## Usage

```ts
import { createReport } from "@atium/core";
import { createJsonReporter } from "@atium/reporter-json";

const report = createReport({ toolVersion, findings, rules, skipped });
const json = await createJsonReporter().render(report);
```

`render` returns the text and writes no files. It rejects with an
`AtiumError` (`MODEL_INVALID`) if the report does not match `ReportSchema`.

The output is deterministic: the keys of every object are sorted, arrays keep
the order of the report, and the report has no date. The order in which
`createReport` receives the findings does not change the output, except
between findings with the same location, `ruleId` and `fingerprint`.

List the new findings with [jq](https://jqlang.org):

```sh
jq '.findings[] | select(.baselineState == "new")' report.json
```

## Configuration

None.

## Documentation

See [13-score-baseline-reports.md §21.5](../../../docs/design/13-score-baseline-reports.md#215-reportes)
for the report and the format of its JSON.
