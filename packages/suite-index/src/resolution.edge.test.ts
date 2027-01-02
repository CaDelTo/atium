import { describe, expect, it } from "vitest";
import { parseSource, playwrightSpec } from "../test/source.js";
import { extractFileIndex } from "./extract-file-index.js";
import { createModuleResolver } from "./module-resolver.js";
import { resolveSuite } from "./resolve-suite.js";
import { sortedNames } from "./sorted-names.js";
import type { ResolvedSuiteFile, SuiteFile } from "./suite-index.js";

// Expected values: docs/design/03-linter.md §11.4, `resolveSuite`.

type Sources = Readonly<Record<string, string>>;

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

const calledFrom = (file: ResolvedSuiteFile | undefined): unknown =>
  file?.calls.map(({ helper }) => helper && `${helper.file} ${helper.helper.name}`);

const specWith = (imports: string, body: string): string =>
  playwrightSpec(imports, `test("works", async () => { ${body} });`);

describe("createModuleResolver", () => {
  it.each<[string, string, string[], string | undefined]>([
    ["a package", "lodash", ["lodash.ts", "a/lodash.ts"], undefined],
    ["a dot file name", ".foo", [".foo.ts", "a/.foo.ts"], undefined],
    ["its directory", ".", ["a/index.ts"], "a/index.ts"],
    ["the parent directory", "..", ["index.ts"], "index.ts"],
    ["a path above the root", "../../x", ["x.ts"], undefined],
    ["a .mjs of a .mts", "./x.mjs", ["a/x.mts"], "a/x.mts"],
    ["a .jsx of a .tsx", "./x.jsx", ["a/x.tsx"], "a/x.tsx"],
    [
      "a path with spaces and accents",
      "./inicio sesión",
      ["a/inicio sesión.ts"],
      "a/inicio sesión.ts",
    ],
    ["a file before a directory", "./x", ["a/x/index.ts", "a/x.ts"], "a/x.ts"],
    ["a module with handwritten types", "./x", ["a/x.d.ts", "a/x.js"], "a/x.js"],
    ["a .js with handwritten types", "./x.js", ["a/x.d.ts", "a/x.js"], "a/x.js"],
  ])("resolves %s", async (...[, specifier, files, expected]) => {
    const resolveModule = await createModuleResolver("/repo", files);

    expect(resolveModule("a/from.ts", specifier)).toBe(expected);
  });
});

describe("resolveSuite edges", () => {
  it("takes the first of two star re-exports with the same name", async () => {
    const files = await resolve(
      indexOf({
        "a.spec.ts": specWith('import { login } from "./barrel";', "login();"),
        "barrel.ts": 'export * from "./z"; export * from "./b";',
        "b.ts": "export function login() {}",
        "z.ts": "export function login() {}",
      }),
    );

    expect(calledFrom(files.get("a.spec.ts"))).toEqual(["z.ts login"]);
  });

  it.each<[string, string, string | null]>([
    ["a called namespace", "pages();", null],
    ["a static method behind a namespace", "pages.Dialog.open();", "pages.ts open"],
    ["a method of a class behind a namespace", "new pages.Dialog().close();", "pages.ts close"],
    ["a called anonymous default", "anonymous();", null],
  ])("resolves %s", async (_name, body, expected) => {
    const imports = 'import * as pages from "./barrel"; import anonymous from "./anonymous";';

    const files = await resolve(
      indexOf({
        "a.spec.ts": specWith(imports, body),
        "anonymous.ts": "export default () => {};",
        "barrel.ts": 'export * from "./pages";',
        "pages.ts": "export class Dialog { static open() {} close() {} }",
      }),
    );

    expect(calledFrom(files.get("a.spec.ts"))).toEqual([expected]);
  });

  it("resolves each import of a file once, however many calls go through a barrel", () => {
    const asked: string[] = [];
    const files = indexOf({
      "a.spec.ts": specWith('import { a, b } from "./barrel";', "a(); b(); a(); b();"),
      "barrel.ts": 'export * from "./a"; export * from "./b";',
      "a.ts": "export function a() {}",
      "b.ts": "export function b() {}",
    });

    resolveSuite(files, (from, specifier) => {
      asked.push(`${from} ${specifier}`);
      return `${specifier.slice(2)}.ts`;
    });

    expect(asked).toHaveLength(4);
    expect(sortedNames(asked)).toEqual([
      "a.spec.ts ./barrel",
      "a.spec.ts @playwright/test",
      "barrel.ts ./a",
      "barrel.ts ./b",
    ]);
  });

  it.each([
    ["overloads", "export function a(x: string): void; export function a(x: unknown) {}"],
    ["a value and a type", "export const a = 1; export type a = number;"],
  ])("counts an import in every export with its name: %s", async (_name, lib) => {
    const files = await resolve(
      indexOf({ "lib.ts": lib, "user.ts": 'import { a } from "./lib";' }),
    );

    const users = files
      .get("lib.ts")
      ?.exports.map(({ references }) => references.map(({ file }) => file));
    expect(users).toEqual([["user.ts"], ["user.ts"]]);
  });

  it("keeps the references of each star re-export apart", async () => {
    const files = await resolve(
      indexOf({
        "barrel.ts": 'export * from "./a"; export * from "./b";',
        "a.ts": "export function a() {}",
        "b.ts": "export function b() {}",
        "user.ts": 'import { b } from "./barrel";',
      }),
    );

    const users = files
      .get("barrel.ts")
      ?.exports.map(({ references }) => references.map(({ file }) => file));
    expect(users).toEqual([[], ["user.ts"]]);
  });

  it("does not change the indexes it is given", async () => {
    const files = indexOf({
      "a.spec.ts": specWith('import { a } from "./lib";', "a();"),
      "lib.ts": "export function a() {}",
    });
    const before = structuredClone(files);

    await resolve(files);

    expect(files).toStrictEqual(before);
  });
});
