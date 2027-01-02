const TEST_FILE = "\\.test\\.ts$";

/** @type {import("dependency-cruiser").IConfiguration} */
module.exports = {
  forbidden: [
    { name: "no-circular", severity: "error", from: {}, to: { circular: true } },
    {
      // An unresolved import would slip past every layer rule, so it fails on its own.
      name: "not-to-unresolvable",
      severity: "error",
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: "core-is-independent",
      severity: "error",
      from: { path: "^packages/core/" },
      to: { path: "^packages/(?!core/)" },
    },
    {
      name: "analyzers-are-isolated",
      severity: "error",
      from: { path: "^packages/analyzers/([^/]+)/" },
      to: { path: "^packages/analyzers/", pathNot: "^packages/analyzers/$1/" },
    },
    {
      name: "analyzers-no-io-packages",
      severity: "error",
      from: { path: "^packages/analyzers/" },
      to: { path: "^packages/(adapters|storage|reporters|cli)/" },
    },
    {
      // 02-code-design.md: an analyzer depends only on `core`, `suite-index` and
      // `@atium/eslint-plugin/syntax`, never on the rest of the plugin.
      name: "analyzers-only-core-suite-index-and-syntax",
      severity: "error",
      from: { path: "^packages/analyzers/([^/]+)/" },
      to: {
        path: "^packages/",
        pathNot: [
          "^packages/analyzers/$1/",
          "^packages/(core|suite-index)/dist/",
          "^packages/eslint-plugin/dist/syntax/",
        ],
      },
    },
    {
      name: "adapters-no-analyzers",
      severity: "error",
      from: { path: "^packages/adapters/" },
      to: { path: "^packages/(analyzers|storage|cli)/" },
    },
    {
      // ADR-0023: the editor loads `@atium/core/pure`, so its graph never reaches
      // configuration, CI detection, storage, the logger or Node modules with I/O.
      name: "core-pure-has-no-io",
      severity: "error",
      // Its tests compare it with the root, so they may import it.
      from: { path: "^packages/core/src/pure/", pathNot: TEST_FILE },
      to: {
        reachable: true,
        path: [
          "^packages/core/src/(config|ci|storage)/",
          "^packages/core/src/(stderr-logger|fail-open|env)\\.ts$",
          "^(node:)?(fs|fs/promises|child_process|net|http|https|zlib|os|worker_threads)$",
        ],
      },
    },
    {
      // The CLI loads `@atium/core/terminal` on every invocation, `--help` included, so it
      // imports nothing. npm packages are excluded from the graph: this rule misses them.
      name: "core-terminal-has-no-imports",
      severity: "error",
      from: { path: "^packages/core/src/terminal\\.ts$" },
      to: {},
    },
    {
      // ADR-0023: the plugin imports only `@atium/core/pure` from other packages;
      // its tests may also use `@atium/core/testing`.
      name: "eslint-plugin-only-core-pure",
      severity: "error",
      from: { path: "^packages/eslint-plugin/", pathNot: TEST_FILE },
      to: { path: "^packages/(?!eslint-plugin/)", pathNot: "^packages/core/dist/pure/" },
    },
    {
      // ADR-0023: suite-index and the analyzers load `@atium/eslint-plugin/syntax`
      // without ESLint, so its graph never reaches the rules or the plugin. npm
      // packages are excluded from the graph: ESLint forbids importing ESLint there.
      name: "eslint-plugin-syntax-no-rules",
      severity: "error",
      from: { path: "^packages/eslint-plugin/src/syntax/", pathNot: TEST_FILE },
      to: {
        reachable: true,
        path: "^packages/eslint-plugin/src/(rules/|(plugin|create-rule|settings|index)\\.ts$)",
      },
    },
    {
      // 02-code-design.md: suite-index depends only on `core` and on
      // `@atium/eslint-plugin/syntax`, never on the rest of the plugin.
      name: "suite-index-only-core-and-syntax",
      severity: "error",
      from: { path: "^packages/suite-index/" },
      to: {
        path: "^packages/(?!suite-index/)",
        pathNot: ["^packages/core/dist/", "^packages/eslint-plugin/dist/syntax/"],
      },
    },
    {
      // 02-code-design.md: a reporter depends only on `core`, never on another reporter.
      name: "reporters-only-core",
      severity: "error",
      from: { path: "^packages/reporters/([^/]+)/" },
      to: {
        path: "^packages/",
        pathNot: ["^packages/core/dist/", "^packages/reporters/$1/"],
      },
    },
    {
      name: "no-test-code-in-src",
      severity: "error",
      // Covers packages/<name>/src and nested ones such as packages/analyzers/<name>/src.
      from: {
        path: "^packages/([^/]+|(adapters|analyzers|storage|reporters)/[^/]+)/src/",
        pathNot: TEST_FILE,
      },
      to: { path: TEST_FILE },
    },
  ],
  options: {
    tsConfig: { fileName: "tsconfig.base.json" },
    // Workspace packages resolve to their built `dist/` through `exports`: keep those
    // files in the graph as targets so the layer rules see them, but do not cruise them.
    doNotFollow: { path: ["node_modules", "(^|/)dist/"] },
    exclude: { path: "(^|/)(coverage|node_modules)/" },
    // Resolve workspace packages through their `exports` like Node does.
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      mainFields: ["module", "main", "types", "typings"],
    },
  },
};
