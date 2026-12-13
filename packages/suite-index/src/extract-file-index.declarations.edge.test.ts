import { describe, expect, it } from "vitest";
import { parseSource, playwrightSpec } from "../test/source.js";
import type { ExtractFileIndexOptions } from "./extract-file-index.js";
import { extractFileIndex } from "./extract-file-index.js";
import type { FileIndex } from "./file-index.js";
import { FileIndexSchema } from "./file-index.js";

const options: ExtractFileIndexOptions = { assertFunctionNames: [], i18n: false };

function indexOf(source: string): FileIndex {
  return extractFileIndex(parseSource(source), source, options);
}

function inTest(...lines: readonly string[]): string {
  return playwrightSpec('test("t", async ({ page }) => {', ...lines, "});");
}

function stateOfFirstTest(index: FileIndex) {
  const [test] = index.tests;
  return {
    moduleReads: test?.moduleReads,
    moduleWrites: test?.moduleWrites,
    fileReads: test?.fileReads,
    fileWrites: test?.fileWrites,
  };
}

describe("extractFileIndex module and file state edge cases", () => {
  it("counts reads and writes of a module variable inside a test.step for its test", () => {
    const index = indexOf(
      playwrightSpec(
        "let shared = 0;",
        'test("t", async () => {',
        '  await test.step("s", async () => {',
        "    shared = 1;",
        '    readFileSync("in.txt");',
        '    writeFileSync("out.txt", "x");',
        "    console.log(shared);",
        "  });",
        "});",
      ),
    );

    expect(stateOfFirstTest(index)).toEqual({
      moduleReads: ["shared"],
      moduleWrites: ["shared"],
      fileReads: ["in.txt"],
      fileWrites: ["out.txt"],
    });
  });

  it.each(["count += 1;", "count++;", "--count;"])(
    "counts %s as a read and a write",
    (statement) => {
      const index = indexOf(playwrightSpec("let count = 0;", `test("t", () => { ${statement} });`));

      expect(stateOfFirstTest(index)).toMatchObject({
        moduleReads: ["count"],
        moduleWrites: ["count"],
      });
    },
  );

  it("indexes a var of a file without imports, which parses as a script", () => {
    const index = indexOf(["var total = 0;", 'test("t", () => { total = 2; });'].join("\n"));

    expect(index.tests[0]?.moduleWrites).toEqual(["total"]);
  });

  it("ignores references outside tests, in hooks and in helpers", () => {
    const index = indexOf(
      playwrightSpec(
        "let shared = 0;",
        "function bump() { shared += 1; readFileSync('a'); }",
        "test.beforeEach(() => { shared = 5; writeFileSync('b', ''); });",
        'test("t", () => {});',
      ),
    );

    expect(stateOfFirstTest(index)).toEqual({
      moduleReads: [],
      moduleWrites: [],
      fileReads: [],
      fileWrites: [],
    });
  });

  it("ignores a shadowing local and a const module variable", () => {
    const index = indexOf(
      playwrightSpec(
        "let a = 0;",
        "const b = 1;",
        'test("t", () => { let a = 1; a = 2; console.log(b); });',
      ),
    );

    expect(stateOfFirstTest(index)).toMatchObject({ moduleReads: [], moduleWrites: [] });
  });

  it("dedupes and sorts names by code unit", () => {
    const index = indexOf(
      playwrightSpec(
        "let b = 0, a = 0, B = 0;",
        'test("t", () => { b; a; B; a; readFileSync("z"); readFileSync("a"); readFileSync("z"); });',
      ),
    );

    expect(stateOfFirstTest(index)).toMatchObject({
      moduleReads: ["B", "a", "b"],
      fileReads: ["a", "z"],
    });
  });

  it.each([
    ["an empty path", 'readFileSync("");'],
    ["a template with an expression", "readFileSync(`dir/${name}.txt`);"],
    ["a variable path", "readFileSync(path);"],
    ["no argument", "readFileSync();"],
  ])("ignores a file read with %s", (_label, call) => {
    const index = indexOf(inTest(call));

    expect(index.tests[0]?.fileReads).toEqual([]);
  });

  it("reads a template literal without expressions and a method call as a file access", () => {
    const index = indexOf(inTest("fs.promises.writeFile(`out.json`, '');"));

    expect(index.tests[0]?.fileWrites).toEqual(["out.json"]);
  });

  it.each([
    ['fs["writeFile"]("out.json", "");'],
    ['fs!.writeFile("out.json", "");'],
    ['writeFile("out.json" as const, "");'],
  ])("sees through computed literal keys and TypeScript wrappers in %s", (call) => {
    const index = indexOf(inTest(call));

    expect(index.tests[0]?.fileWrites).toEqual(["out.json"]);
  });

  it("keeps Windows and Unicode paths as written", () => {
    const index = indexOf(inTest('readFileSync("C:\\\\data\\\\ñandú-日本.json");'));

    expect(index.tests[0]?.fileReads).toEqual(["C:\\data\\ñandú-日本.json"]);
  });
});

describe("extractFileIndex declaration edge cases", () => {
  it("indexes export default function, named and anonymous", () => {
    const named = indexOf("export default function named() {}");
    const anonymous = indexOf("export default function () {}");

    expect(named.exports).toEqual([
      { exported: "default", local: "named", source: null, typeOnly: false },
    ]);
    expect(named.helpers.map((h) => h.name)).toEqual(["named"]);
    expect(named.helpers[0]?.exported).toBe(true);
    expect(anonymous.exports[0]).toMatchObject({ exported: "default", local: null });
    expect(anonymous.helpers).toEqual([]);
  });

  it("indexes export default class members and ignores an anonymous class", () => {
    const named = indexOf(
      "export default class Page { go() {} open = () => {}; static s() {} get g() { return 1; } x = 1; }",
    );
    const anonymous = indexOf("export default class { go() {} }");

    expect(named.helpers.map((h) => [h.name, h.className, h.exported])).toEqual([
      ["go", "Page", true],
      ["open", "Page", true],
      ["s", "Page", true],
    ]);
    expect(anonymous.helpers).toEqual([]);
    expect(anonymous.exports[0]).toMatchObject({ exported: "default", local: null });
  });

  it("indexes calls inside nested functions of a helper for the helper", () => {
    const index = indexOf(
      playwrightSpec(
        "async function outer(page) {",
        "  const inner = async () => { await expect(page).toHaveURL('/'); await page.goto('/'); };",
        "  await inner();",
        "}",
      ),
    );

    expect(index.helpers[0]).toMatchObject({ name: "outer", assertions: 1 });
    expect(index.helpers[0]?.calls).toContain("inner");
  });

  it("indexes overloads and abstract methods without throwing", () => {
    const source = [
      "class A {",
      "  m(a: string): void;",
      "  m(a: number): void;",
      "  m(a: any) { foo(); }",
      "}",
      "abstract class B { abstract n(): void; k() { bar(); } }",
    ].join("\n");

    const index = indexOf(source);

    expect(index.helpers.map((h) => `${h.className ?? ""}.${h.name}`)).toEqual(["A.m", "B.k"]);
  });

  it.each([
    ['"quoted-key"', "quoted-key"],
    ["plain", "plain"],
  ])("indexes the fixture key %s", (key, name) => {
    const index = indexOf(
      playwrightSpec(`export const t2 = test.extend({ ${key}: async () => {} });`),
    );

    expect(index.fixtures.map((f) => f.name)).toEqual([name]);
  });

  it("ignores empty, computed and spread fixture keys", () => {
    const index = indexOf(
      playwrightSpec('const k = "x";', 'const t2 = test.extend({ ...a, [k]: 1, "": 2, real: 3 });'),
    );

    expect(index.fixtures.map((f) => f.name)).toEqual(["real"]);
  });

  it("ignores a class member with an empty string key", () => {
    const index = indexOf('class A { "" () {} "a-b" () {} }');

    expect(index.helpers.map((h) => h.name)).toEqual(["a-b"]);
  });

  it("indexes string-named imports and exports", () => {
    const index = indexOf(
      [
        'import { "a-b" as x } from "m";',
        "const y = 1;",
        'export { y as "c-d" };',
        'export { "e-f" as z } from "n";',
      ].join("\n"),
    );

    expect(index.imports[0]?.bindings).toEqual([{ imported: "a-b", local: "x", typeOnly: false }]);
    expect(index.exports.map((e) => [e.exported, e.local, e.source])).toEqual([
      ["c-d", "y", null],
      ["z", "e-f", "n"],
    ]);
  });

  it("indexes export * as ns and export * from", () => {
    const index = indexOf('export * as ns from "m";\nexport * from "n";');

    expect(index.exports).toEqual([
      { exported: "ns", local: null, source: "m", typeOnly: false },
      { exported: "*", local: null, source: "n", typeOnly: false },
    ]);
  });

  it("indexes export import by its alias name and ignores export =", () => {
    const index = indexOf("export import A = B.C;\nexport = foo;");

    expect(index.exports.map((e) => e.exported)).toEqual(["A"]);
  });

  it("indexes a mocha context as a describe", () => {
    const index = indexOf('context("c", () => { it("t", () => {}); });');

    expect(index.describes.map((d) => d.titlePath)).toEqual([["c"]]);
    expect(index.tests[0]?.titlePath).toEqual(["c", "t"]);
  });

  it("produces an index that passes FileIndexSchema for odd inputs and is deterministic", () => {
    const sources = [
      "",
      "export default function () {}",
      'export * as ns from "m";',
      'class A { "" () {} "a-b" () {} }',
      playwrightSpec("let n = 0;", 'test("t", () => { n++; readFileSync(""); });'),
      'import { "a-b" as x } from "m";\nexport { x as "c-d" };',
    ];

    for (const source of sources) {
      const first = indexOf(source);
      expect(FileIndexSchema.parse(first)).toEqual(first);
      expect(indexOf(source)).toEqual(first);
    }
  });
});
