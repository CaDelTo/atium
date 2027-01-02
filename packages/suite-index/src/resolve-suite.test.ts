import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseSource, playwrightSpec } from "../test/source.js";
import { extractFileIndex } from "./extract-file-index.js";
import { resolveSuite } from "./resolve-suite.js";
import type { HelperRef, ResolvedSuiteFile, SuiteFile } from "./suite-index.js";

// Expected values: docs/design/03-linter.md §11.4, `resolveSuite`.

type Sources = Readonly<Record<string, string>>;

/** Indexes files that are all in one directory. */
function indexOf(sources: Sources): readonly SuiteFile[] {
  return Object.entries(sources).map(([path, source]) => ({
    path,
    index: extractFileIndex(parseSource(source), source, {
      framework: "playwright",
      assertFunctionNames: ["verify*"],
      i18n: false,
    }),
  }));
}

/** Resolves the files with a fake resolver that maps `./x` to `x.ts`. */
function resolve(files: readonly SuiteFile[]): ReadonlyMap<string, ResolvedSuiteFile> {
  const paths = new Set(files.map((file) => file.path));
  const resolved = resolveSuite(files, (_from, specifier) => {
    const file = `${specifier.replace("./", "")}.ts`;
    return paths.has(file) ? file : undefined;
  });
  return new Map(resolved.map((file) => [file.path, file]));
}

/** A spec with the given module code and a test with the given body. */
const specWith = (moduleCode: string, body: string): string =>
  playwrightSpec(moduleCode, `test("works", async ({ page }) => { ${body} });`);

const nameOf = ({ file, helper }: HelperRef): string =>
  [file, helper.className, helper.name].filter((part) => part !== null).join(" ");

/** The helpers each test of a file reaches, such as `login.ts login @1`. */
const reachedFrom = (file: ResolvedSuiteFile | undefined): unknown =>
  file?.tests.map(({ helpers }) => helpers.map((ref) => `${nameOf(ref)} @${String(ref.level)}`));

const calledFrom = (file: ResolvedSuiteFile | undefined): unknown =>
  file?.calls.map(({ helper }) => helper && nameOf(helper));

describe("resolveSuite", () => {
  it("AC-3: gives the same resolution for any order of the files", () => {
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

    fc.assert(
      fc.property(anyOrder, (shuffled) => {
        const resolved = resolve(shuffled);

        const summary = files.map(({ path }) => {
          const file = resolved.get(path);
          return [path, reachedFrom(file), calledFrom(file)];
        });
        expect(summary).toEqual([
          [
            "a.spec.ts",
            [["login.ts login @1", "pages.ts LoginPage open @1"]],
            ["login.ts login", "pages.ts LoginPage open"],
          ],
          [
            "b.spec.ts",
            [["pages.ts LoginPage open @1", "login.ts login @2"]],
            ["pages.ts LoginPage open"],
          ],
          ["barrel.ts", [], []],
          ["login.ts", [], []],
          ["pages.ts", [], ["login.ts login"]],
        ]);
      }),
      { seed: 20261231, numRuns: 50 },
    );
  });

  it.each([
    ["star cycle", 'export * from "./b";', 'export * from "./a";', "{ login }"],
    ["named cycle", 'export { login } from "./b";', 'export { login } from "./a";', "{ login }"],
    ["star and a default", 'export * from "./b";', "export default function f() {}", "login"],
  ])("leaves a call unresolved after a %s", (...[, a, b, imported]) => {
    const spec = specWith(`import ${imported} from "./a";`, "login();");

    const file = resolve(indexOf({ "a.spec.ts": spec, "a.ts": a, "b.ts": b })).get("a.spec.ts");

    expect(calledFrom(file)).toEqual([null]);
    expect(reachedFrom(file)).toEqual([[]]);
  });

  it("gives every call of a file, in source order, with the helper it goes to", () => {
    const imports = 'import { login, gone } from "./login"; test.beforeEach(() => { login(); });';
    const files = indexOf({
      "a.spec.ts": specWith(imports, "gone(); login();"),
      "login.ts": "export function login() {}",
    });

    const file = resolve(files).get("a.spec.ts");

    expect(calledFrom(file)).toEqual(["login.ts login", null, "login.ts login"]);
    expect(file?.calls.map(({ call }) => call)).toEqual(files[0]?.index.helperCalls);
  });

  // The hook of the spec calls an unknown helper, which is not a call of the test.
  it.each<[boolean, string, string]>([
    [true, "a function of a package", "wait();"],
    [true, "a file that is not in the index", "gone();"],
    [true, "a call without a target", "pages[page.name]();"],
    [true, "a member that is not a helper", "new LoginPage().missing();"],
    [true, "a member of a property", "new LoginPage().header.open();"],
    [true, "an export that is not a function", "settings();"],
    [true, "a level 1 helper that calls a private method", "new LoginPage().hide();"],
    [true, "a level 1 helper that calls a package", "waits();"],
    [false, "a level 2 helper that calls a package", "callsWaits();"],
    [false, "a known helper", "new LoginPage().open();"],
    [false, "an action on a Page Object", "new LoginPage().goto();"],
    [false, "an assertion of a Page Object", "new LoginPage().verifyTotal();"],
    [false, "no helper", ""],
  ])("gives hasUnknownCalls %s to a test with %s", (expected, _name, body) => {
    const files = resolve(
      indexOf({
        "a.spec.ts": specWith(
          `import { wait } from "some-package";
          import { gone } from "./gone";
          import * as pages from "./pages";
          import { LoginPage } from "./pages";
          import { callsWaits, settings, waits } from "./steps";
          test.beforeEach(() => { wait(); });`,
          body,
        ),
        "pages.ts": `class Header { open() {} }
          export class LoginPage {
            header = new Header();
            #close() {}
            hide() { this.#close(); }
            open() {}
          }`,
        "steps.ts": `import { wait } from "some-package";
          export const settings = {};
          export function waits() { wait(); }
          export function callsWaits() { waits(); }`,
      }),
    );

    expect(files.get("a.spec.ts")?.tests.map((test) => test.hasUnknownCalls)).toEqual([expected]);
  });

  it.each<[string, string, string, string[]]>([
    [
      "a helper once, with its lowest level",
      "export function a() { b(); } export function b() {}",
      "a(); b(); a();",
      ["steps.ts a @1", "steps.ts b @1"],
    ],
    [
      "the closest helpers first",
      "export function a() { c(); } export function b() { c(); } function c() {}",
      "a(); b();",
      ["steps.ts a @1", "steps.ts b @1", "steps.ts c @2"],
    ],
    [
      "helpers that call each other",
      "export function a() { b(); } export function b() { a(); }",
      "a();",
      ["steps.ts a @1", "steps.ts b @2"],
    ],
    ["a helper that calls itself", "export function a() { a(); }", "a();", ["steps.ts a @1"]],
    [
      "a helper of the same file at level 1",
      "export function a() {}",
      "local();",
      ["a.spec.ts local @1", "steps.ts a @2"],
    ],
  ])("reaches %s", (...[, steps, body, expected]) => {
    const spec = specWith('import { a, b } from "./steps"; function local() { a(); }', body);

    const files = resolve(indexOf({ "a.spec.ts": spec, "steps.ts": steps }));

    expect(reachedFrom(files.get("a.spec.ts"))).toEqual([expected]);
  });

  it.each([
    ["a function", "open();", "pages.ts open @1"],
    ["a method", "new Menu().open();", "pages.ts Menu open @1"],
    ["a static method", "Dialog.open();", "pages.ts Dialog open @1"],
    ["a function of a namespace", "pages.open();", "pages.ts open @1"],
  ])("does not confuse %s with others of the same name", (_name, body, expected) => {
    const files = resolve(
      indexOf({
        "a.spec.ts": specWith(
          'import * as pages from "./pages"; import { Dialog, Menu, open } from "./pages";',
          body,
        ),
        "pages.ts": `export class Menu { open() {} }
          export class Dialog { static open() {} }
          export function open() {}`,
      }),
    );

    expect(reachedFrom(files.get("a.spec.ts"))).toEqual([[expected]]);
  });
});
