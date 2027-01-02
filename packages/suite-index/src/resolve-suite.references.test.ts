import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseSource, playwrightSpec } from "../test/source.js";
import { extractFileIndex } from "./extract-file-index.js";
import { createModuleResolver } from "./module-resolver.js";
import { resolveSuite } from "./resolve-suite.js";
import type { ResolvedSuiteFile, SuiteFile } from "./suite-index.js";

// Expected values: docs/design/03-linter.md §11.4, `resolveSuite`.

type Sources = Readonly<Record<string, string>>;

/** Indexes files that are all in one directory. */
function indexOf(sources: Sources): readonly SuiteFile[] {
  const settings = { framework: "playwright", assertFunctionNames: [], i18n: false } as const;
  return Object.entries(sources).map(([path, source]) => ({
    path,
    index: extractFileIndex(parseSource(source), source, settings),
  }));
}

async function resolve(
  files: readonly SuiteFile[],
): Promise<ReadonlyMap<string, ResolvedSuiteFile>> {
  const paths = files.map((file) => file.path);
  const resolved = resolveSuite(files, await createModuleResolver("/repo", paths));
  return new Map(resolved.map((file) => [file.path, file]));
}

/** A spec with the given import and a test with the given body. */
const specWith = (imports: string, body: string): string =>
  playwrightSpec(imports, `test("works", async () => { ${body} });`);

/** The references of each export of a file, such as `a.ts import, b.ts import type`. */
const referencesTo = (file: ResolvedSuiteFile | undefined): unknown =>
  file?.exports.map(({ export: { exported }, references }) => [
    exported,
    references
      .map(({ file: from, kind, typeOnly }) => `${from} ${kind}${typeOnly ? " type" : ""}`)
      .join(", "),
  ]);

describe("resolveSuite references", () => {
  it("AC-3: gives the same references for any order of the files", async () => {
    const files = indexOf({
      "a.spec.ts": specWith(
        'import { signIn } from "./barrel"; import { LoginPage } from "./pages";',
        "signIn(); new LoginPage().open();",
      ),
      "b.spec.ts": specWith('import { LoginPage } from "./pages";', "new LoginPage().open();"),
      "barrel.ts": 'export { login as signIn } from "./login";',
      "login.ts": "export function login() {}",
      "pages.ts": 'import { login } from "./login"; export class LoginPage { open() { login(); } }',
    });
    const anyOrder = fc.shuffledSubarray([...files], { minLength: files.length });

    await fc.assert(
      fc.asyncProperty(anyOrder, async (shuffled) => {
        const resolved = await resolve(shuffled);

        const summary = files.map(({ path }) => [path, referencesTo(resolved.get(path))]);
        expect(summary).toEqual([
          ["a.spec.ts", []],
          ["b.spec.ts", []],
          ["barrel.ts", [["signIn", "a.spec.ts import"]]],
          ["login.ts", [["login", "a.spec.ts import, barrel.ts re-export, pages.ts import"]]],
          ["pages.ts", [["LoginPage", "a.spec.ts import, b.spec.ts import"]]],
        ]);
      }),
      { seed: 20261231, numRuns: 50 },
    );
  });

  // The references from user.ts to the exports `login`, `default` and `User` of login.ts.
  it.each([
    ["export {};", "", "", ""],
    ['import { login } from "./login";', "user.ts import", "", ""],
    ['import setUp from "./login";', "", "user.ts import", ""],
    ['import type { User } from "./login";', "", "", "user.ts import type"],
    ['import { login, type User } from "./login";', "user.ts import", "", "user.ts import type"],
    ['import * as all from "./login";', "user.ts import", "user.ts import", "user.ts import"],
    ['export { login as signIn } from "./login";', "user.ts re-export", "", ""],
    ['export type { User } from "./login";', "", "", "user.ts re-export type"],
    ['export * from "./login";', "user.ts re-export", "", "user.ts re-export"],
  ])("counts the references of %s", async (...[user, login, setUp, type]) => {
    const files = await resolve(
      indexOf({
        "login.ts":
          "export function login() {} export default function setUp() {} export type User = string;",
        "user.ts": user,
      }),
    );

    expect(referencesTo(files.get("login.ts"))).toEqual([
      ["login", login],
      ["default", setUp],
      ["User", type],
    ]);
  });

  it.each([
    ["named", "login", 'export { login } from "./login";'],
    ["star", "*", 'export * from "./login";'],
  ])("counts an import in every export it goes through: %s", async (_name, exported, barrel) => {
    const files = await resolve(
      indexOf({
        "a.spec.ts": 'import { login } from "./barrel";',
        "barrel.ts": barrel,
        "login.ts": "export function login() {}",
      }),
    );

    expect(referencesTo(files.get("barrel.ts"))).toEqual([[exported, "a.spec.ts import"]]);
    expect(referencesTo(files.get("login.ts"))).toEqual([
      ["login", "a.spec.ts import, barrel.ts re-export"],
    ]);
  });

  it.each([
    ["a named re-export", 'export { login } from "./login";', "login"],
    ["a star re-export", 'export * from "./login";', "*"],
  ])("counts a namespace import behind %s", async (_name, barrel, exported) => {
    const files = await resolve(
      indexOf({
        "a.spec.ts": 'import * as all from "./barrel";',
        "barrel.ts": barrel,
        "login.ts": "export function login() {}",
      }),
    );

    expect(referencesTo(files.get("barrel.ts"))).toEqual([[exported, "a.spec.ts import"]]);
    expect(referencesTo(files.get("login.ts"))).toEqual([
      ["login", "a.spec.ts import, barrel.ts re-export"],
    ]);
  });

  it.each([
    ["an import exported later", 'import { a } from "./lib"; export { a };', "user.ts import"],
    [
      "two imports of one export",
      'import { a } from "./lib"; import { a as b } from "./lib";',
      "user.ts import, user.ts import",
    ],
    ["a side effect import", 'import "./lib";', ""],
  ])("counts the references of %s", async (_name, user, expected) => {
    const files = await resolve(indexOf({ "lib.ts": "export function a() {}", "user.ts": user }));

    expect(referencesTo(files.get("lib.ts"))).toEqual([["a", expected]]);
  });

  it("counts a namespace re-export in every export, default included", async () => {
    const files = await resolve(
      indexOf({
        "barrel.ts": 'export * as ns from "./lib";',
        "lib.ts": "export function a() {} export default function b() {}",
      }),
    );

    expect(referencesTo(files.get("lib.ts"))).toEqual([
      ["a", "barrel.ts re-export"],
      ["default", "barrel.ts re-export"],
    ]);
  });

  const twoStars = {
    "a.spec.ts": specWith('import { login } from "./barrel";', "login();"),
    "barrel.ts": 'export * from "./z"; export * from "./b";',
    "b.ts": "export function login() {}",
    "z.ts": "export function login() {}",
  };

  it("counts an import in the first of two star re-exports with the same name", async () => {
    const files = await resolve(indexOf(twoStars));

    expect(referencesTo(files.get("z.ts"))).toEqual([
      ["login", "a.spec.ts import, barrel.ts re-export"],
    ]);
  });

  it("does not count a star re-export in a name that an earlier star already gives", async () => {
    const files = await resolve(indexOf(twoStars));

    expect(referencesTo(files.get("b.ts"))).toEqual([["login", ""]]);
  });
});
