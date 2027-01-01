import { defineConfig } from "tsup";

export default defineConfig({
  // Only the binary: the package has no programmatic API. Each command's
  // implementation is a separate chunk, loaded when the command runs, so
  // `atium --help` stays fast (05-performance.md, "Arranque del CLI").
  entry: { bin: "src/bin.ts" },
  format: ["esm"],
  splitting: true,
  // Every invocation loads it, so it is bundled: the binary must start and report
  // an internal error even if `@atium/core` is missing (18-cli-config.md §26.2).
  noExternal: ["@atium/core/terminal"],
  sourcemap: true,
  clean: true,
  target: "node22",
  banner: { js: "#!/usr/bin/env node" },
});
