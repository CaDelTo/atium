# @atium/suite-index

Cross-file index of a Playwright or Cypress test suite. `atium lint` builds
it to run the cross-file rules (E2E006b, E2E007, E2E008, E2E011 and E2E013),
which ESLint cannot check one file at a time.

> Atium is a provisional codename and this package is not published to npm yet.
> It is internal: only Atium's own packages use it.

It provides:

- `buildSuiteIndex`, which finds, reads and parses the files of a suite,
  follows their imports and helper calls, and gives its `SuiteIndex`;
- `extractFileIndex`, which extracts the `FileIndex` of one parsed file;
- `titlePathAt`, which gives the titles of the test or describe at a position of
  an indexed file, for the fingerprint of a finding;
- `FileIndexSchema` with `FILE_INDEX_SCHEMA_VERSION`.

The cache arrives with the next changes of the V1 phase.

## Installation

Not published yet. Inside this repository, add it as a workspace dependency:

```json
{
  "dependencies": {
    "@atium/suite-index": "workspace:*"
  }
}
```

Requires Node.js 22 or later. It depends on `@atium/eslint-plugin`, of which
it loads only the `syntax` entry, which never loads ESLint; your package
manager may still warn about the plugin's ESLint peer dependency.

## Usage

```ts
import { buildSuiteIndex } from "@atium/suite-index";

const suite = await buildSuiteIndex({
  root: process.cwd(),
  include: ["tests"],
  exclude: ["tests/legacy/**"],
  settingsOf: (file) => ({ assertFunctionNames: ["verify*"], i18n: false }),
  logger,
});
for (const { path, tests, exports } of suite.files) {
  for (const { test, helpers, hasUnknownCalls } of tests) {
    console.log(path, test.fullTitle, helpers.length, hasUnknownCalls);
  }
  console.log(exports.filter(({ references }) => references.length === 0));
}
```

Besides its `index`, each file has what the other files tell about it: the
helpers each test reaches up to two calls away, the helper each call goes to,
and the uses of each export. It follows relative imports and the path aliases of
`tsconfig.json`, to indexed files only; `hasUnknownCalls` tells when a test calls
something else.

It never reads a file whose real path is outside `root`. A file that cannot be
read or parsed, or is over 1 MiB, is left out with a warning.

To index a file that is already parsed:

```ts
import { extractFileIndex } from "@atium/suite-index";

// `program` is the AST of the file from the parser of typescript-eslint,
// with the `parent` of every node set, as ESLint leaves it.
const index = extractFileIndex(program, source, {
  assertFunctionNames: ["verify*"],
  i18n: false,
});
for (const test of index.tests) {
  console.log(test.fullTitle, test.actions.length, test.assertions.length);
}
```

`extractFileIndex` is pure: it does not change the AST, never throws and
gives the same index for the same source and options. Besides the calls of
each test, `index.helperCalls` tells which imported name, function or class of
the file each helper call goes to (`const p = new LoginPage(page); p.open()`
goes to `open` of `LoginPage`).

## Configuration

`buildSuiteIndex`:

| Option       | Default    | Meaning                                                                                  |
| ------------ | ---------- | ---------------------------------------------------------------------------------------- |
| `root`       | (required) | Directory that holds the suite.                                                          |
| `include`    | (required) | Paths or globs relative to `root`; a directory covers its contents.                      |
| `exclude`    | (required) | Paths or globs to leave out. `node_modules` and the `.git` of `root` always are.                       |
| `settingsOf` | (required) | Gives the settings below for a file, also as a promise; `undefined` leaves the file out. |
| `logger`     | (required) | Receives the warnings.                                                                   |
| `signal`     | none       | Cancels the build between files.                                                         |

Settings of each file, also the options of `extractFileIndex`:

| Option                | Default                   | Meaning                                                                   |
| --------------------- | ------------------------- | ------------------------------------------------------------------------- |
| `framework`           | detected from the imports | `settings.atium.framework` of the file.                                   |
| `assertFunctionNames` | (required)                | `settings.atium.assertFunctionNames`: helpers that count as an assertion. |
| `i18n`                | (required)                | `settings.atium.i18n`: whether selectors by visible text drop a level.    |

For `buildSuiteIndex`, `settingsOf` can also give `pageObjectDirs`
(`settings.atium.pageObjectDirs`, by default none): globs relative to `root`. Each
file says in `isPageObject` whether they cover it.

## Documentation

See [03-linter.md §11.4](../../docs/design/03-linter.md#114-reglas-cross-file)
for the shape of the index.
