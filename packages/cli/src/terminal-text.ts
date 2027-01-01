// Loaded by every invocation, `--help` included: it must not import the root
// of `@atium/core` (05-performance.md, "Arranque del CLI"). This entry has no
// imports, and tsup bundles it, so the binary starts even without `@atium/core`.
export { terminalText } from "@atium/core/terminal";
