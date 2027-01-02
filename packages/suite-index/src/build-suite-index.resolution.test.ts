import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FakeLogger } from "@atium/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { writeFiles } from "../test/project.js";
import { playwrightSpec } from "../test/source.js";
import { buildSuiteIndex } from "./build-suite-index.js";
import type { ResolvedSuiteFile } from "./suite-index.js";

// Expected values: docs/design/03-linter.md §11.4, `resolveSuite`.

/** A spec with the given import and a test with the given body. */
const specWith = (imports: string, body: string): string =>
  playwrightSpec(imports, `test("works", async ({ page }) => { ${body} });`);

/** What each test of a file reaches: file, class, name and level of each helper. */
const reachedFrom = (file: ResolvedSuiteFile | undefined): unknown =>
  file?.tests.map(({ helpers }) =>
    helpers.map(({ file: from, helper, level }) => [from, helper.className, helper.name, level]),
  );

describe("buildSuiteIndex resolution", () => {
  let directory: string;
  let root: string;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "atium-resolution-"));
    root = path.join(directory, "suite");
    await mkdir(root);
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  /** Builds the index of a project and gives its files by path. */
  const build = async (
    sources: Readonly<Record<string, string>>,
  ): Promise<ReadonlyMap<string, ResolvedSuiteFile>> => {
    await writeFiles(root, sources);
    const { files } = await buildSuiteIndex({
      root,
      include: ["."],
      exclude: [],
      settingsOf: () => ({ assertFunctionNames: [], i18n: false }),
      logger: new FakeLogger(),
    });
    return new Map(files.map((file) => [file.path, file]));
  };

  it("AC-1: resolves an imported helper one and two calls away, and not three", async () => {
    const files = await build({
      "a.spec.ts": specWith('import { first } from "./first";', "await first();"),
      "first.ts": 'import { second } from "./second"; export const first = () => second();',
      "second.ts": 'import { third } from "./third"; export function second() { third(); }',
      "third.ts": "export function third() {}",
    });

    expect(reachedFrom(files.get("a.spec.ts"))).toEqual([
      [
        ["first.ts", null, "first", 1],
        ["second.ts", null, "second", 2],
      ],
    ]);
  });

  it("AC-1: resolves the methods of an imported Page Object, also through another Page Object", async () => {
    const files = await build({
      "pages/header.ts": "export class Header { openMenu() {} }",
      "pages/login-page.ts": `import { Header } from "./header";
        export class LoginPage { header = new Header(); open() { this.header.openMenu(); } }`,
      "tests/a.spec.ts": specWith(
        'import { LoginPage } from "../pages/login-page";',
        "const login = new LoginPage(page); await login.open();",
      ),
    });

    expect(reachedFrom(files.get("tests/a.spec.ts"))).toEqual([
      [
        ["pages/login-page.ts", "LoginPage", "open", 1],
        ["pages/header.ts", "Header", "openMenu", 2],
      ],
    ]);
  });

  it.each<[string, string, string, string]>([
    ["named", 'export { login } from "./login";', "{ login }", "login();"],
    ["renamed", 'export { login as signIn } from "./login";', "{ signIn }", "signIn();"],
    ["as default", 'export { login as default } from "./login";', "signIn", "signIn();"],
    ["star", 'export * from "./login";', "{ login }", "login();"],
    ["star, from a namespace", 'export * from "./login";', "* as all", "all.login();"],
    ["namespace", 'export * as auth from "./login";', "{ auth }", "auth.login();"],
    ["imported first", 'import { login as go } from "./login"; export { go };', "{ go }", "go();"],
  ])(
    "AC-1: follows named, renamed and star re-exports to the definition: %s",
    async (...[, barrel, imported, body]) => {
      const files = await build({
        "a.spec.ts": specWith(`import ${imported} from "./outer";`, body),
        "barrel.ts": barrel,
        "login.ts": "export function login() {}",
        "outer.ts": 'export * from "./barrel"; export { default } from "./barrel";',
      });

      expect(reachedFrom(files.get("a.spec.ts"))).toEqual([[["login.ts", null, "login", 1]]]);
    },
  );

  it.each([
    ["without extension", "./login", "tests/login.ts"],
    ["with the .js of a .ts file", "./login.js", "tests/login.ts"],
    ["to a directory with an index", "../login", "login/index.ts"],
  ])(
    "AC-1: without tsconfig, resolves relative imports: %s",
    async (_name, specifier, definition) => {
      const files = await build({
        "tests/a.spec.ts": specWith(`import { login } from "${specifier}";`, "login();"),
        [definition]: "export function login() {}",
      });

      expect(reachedFrom(files.get("tests/a.spec.ts"))).toEqual([[[definition, null, "login", 1]]]);
    },
  );

  it("AC-2: does not resolve an import to a file outside the root", async () => {
    await writeFiles(directory, { "outside/login.ts": "export function login() {}" });

    const files = await build({
      "a.spec.ts": specWith('import { login } from "../outside/login";', "login();"),
    });

    expect([...files.keys()]).toEqual(["a.spec.ts"]);
    expect(files.get("a.spec.ts")?.calls.map(({ helper }) => helper)).toEqual([null]);
    expect(files.get("a.spec.ts")?.tests).toEqual([
      expect.objectContaining({ helpers: [], hasUnknownCalls: true }),
    ]);
  });
});
