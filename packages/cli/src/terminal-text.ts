// Loaded by every invocation, `--help` included: it must not import the root
// of `@atium/core` (05-performance.md, "Arranque del CLI"). This entry has no
// imports of its own.
export { terminalText } from "@atium/core/terminal";
