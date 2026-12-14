import { parse } from "@typescript-eslint/typescript-estree";
import { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import { createRuleTester } from "../../test/rule-tester.js";
import { createPlugin } from "../plugin.js";
import { noHardcodedSecret } from "./no-hardcoded-secret.js";

// Edge cases of E2E012 beyond the AC tests. Expected results come from
// 03-linter.md §11.3.1 (bullet E2E012), not from running the rule. Secrets are
// assembled with join so that scanners do not flag this file; none contains a
// word of PLACEHOLDER_SECRET_WORDS.

/** 16 distinct code points: H = 4 >= 3.5. */
const HIGH = "k9Vq2LmZ7xR4pT8w";
const HIGH_2 = "Hn3Jc6Yb1Fd5Gs0e";
const HIGH_3 = "Wq8Zr4Nt7Yc2Lp5X";
/** `count` distinct astral emoji: H = log2(count) per code point. */
const emoji = (count: number) =>
  Array.from({ length: count }, (_, i) => String.fromCodePoint(0x1f600 + i)).join("");
/** `count` distinct lone surrogates. */
const loneSurrogates = (count: number) =>
  Array.from({ length: count }, (_, i) => String.fromCharCode(0xd800 + i)).join("");
const JWT = ["eyJhbGciOiJIUzI1NiJ9", "eyJzdWIiOiIxMjM0In0", "c2lnbmF0dXJl-_"].join(".");
/** An unsigned JWT: the signature is empty but its dot stays (alg none). */
const JWT_UNSIGNED = ["eyJhbGciOiJub25lIn0", "eyJzdWIiOiIxMjM0In0", ""].join(".");
const JWT_TWO_PARTS = ["eyJhbGciOiJub25lIn0", "eyJzdWIiOiIxMjM0In0"].join(".");
const AWS_KEY = ["AKIA", "Q7RZ3MXW5KVN2BLD"].join("");
/** Same shape as AWS_KEY, with a placeholder word in the uppercase alphabet. */
const AWS_KEY_WITH_TEST = ["AKIA", "TESTQ7RZ3MXW5KVN"].join("");

const str = (value: string) => JSON.stringify(value);
const S = str(HIGH);
const S2 = str(HIGH_2);
const S3 = str(HIGH_3);

const byName = (name: string) => ({ messageId: "secretValue" as const, data: { name } });
const byPattern = (pattern: string) => ({ messageId: "secretPattern" as const, data: { pattern } });

const ruleTester = createRuleTester();

const VALID: readonly string[] = [
  // Keys that are not simple names.
  `const o = { [tokenKey]: ${S} };`,
  `const o = { 1: ${S} };`,
  `const o = { token() { return ${S}; } };`,
  `const o = { get token() { return ${S}; } };`,
  `class A { get token() { return ${S}; } }`,
  `const o = { [${S2}]: ${S} };`,
  `const o = { [${S}]: 1 };`,
  `class A { [${S2}] = ${S}; }`,
  // The key of a property is a literal too, but it names its value.
  `const o = { ${S2}: 1 };`,
  // Positions that give no name.
  `const token = [${S}];`,
  `token = [${S}];`,
  `const token = cond ? ${S} : 1;`,
  `const token = ${S} || "";`,
  `const token = ${S} + "x";`,
  `function f() { const token = 1; return ${S}; }`,
  `export default ${S};`,
  `new Foo(${S});`,
  `new setToken(${S});`,
  `new Foo("token", ${S});`,
  `"token"(${S});`,
  `fn()(${S});`,
  `foo(${S});`,
  `enum E { token = ${S} }`,
  `interface I { token: ${S} }`,
  `type T = { token: ${S} };`,
  `const token = "";`,
  // Previous argument: empty, a secret, an expression.
  `setItem("", ${S});`,
  `setItem(${S2}, ${S});`,
  `setItem(\`\${a}\`, ${S});`,
  // Names that do not contain a fragment, after the §28.1 normalization.
  `const key = ${S};`,
  `const keyboard = ${S};`,
  `const pass = ${S};`,
  `const apiVersion = ${S};`,
  `const cardNumber = ${S};`,
  `const tokn = ${S};`,
  // Names that are keys of Object.prototype or special: never a secret name.
  `const constructor = ${S};`,
  `const toString = ${S};`,
  `const hasOwnProperty = ${S};`,
  `const __proto__ = ${S};`,
  `o.__proto__ = ${S};`,
  `o.constructor = ${S};`,
  `const o = { __proto__: ${S} };`,
  `const o = { ["__proto__"]: ${S} };`,
  `const o = { constructor: ${S} };`,
  // Computed with a variable.
  `o[password] = ${S};`,
  // Tagged template with an invalid escape (cooked is null), and templates with ${}.
  "const token = tag`\\u{`;",
  `const token = \`\${a}${HIGH}\`;`,
  // Entropy below the threshold with a secret name.
  `const token = "k9Vq2LmZ7xR";`,
  `const token = "aaaaaaaaaaaaaaaa";`,
  // 11 astral code points: H = log2(11) = 3.459 < 3.5 (code points, not UTF-16 units).
  `const token = ${str(emoji(11))};`,
  `const token = ${str(loneSurrogates(11))};`,
  // Placeholder words, in any case, defeat both patterns and names.
  `const token = "k9Vq2LmZ7xR4pT8w_MoCk";`,
  `const token = "FAKE_k9Vq2LmZ7xR4pT8w";`,
  `const token = "k9Vq2LmZ7xR4pT8w-SamPle";`,
  `const x = ${str(JWT + ".Test")};`,
  `const x = ${str(AWS_KEY_WITH_TEST)};`,
  // Patterns that are not complete.
  `const x = ${str(JWT_TWO_PARTS)};`,
  `const x = ${str(AWS_KEY.slice(0, -1))};`,
  `const x = ${str(AWS_KEY + "A")};`,
  // A pattern inside a template with an expression: only templates without ${} count.
  `const x = \`\${a}${JWT}\`;`,
];

describe("no-hardcoded-secret edge cases", () => {
  ruleTester.run("no-hardcoded-secret edge", noHardcodedSecret, {
    valid: [...VALID],
    invalid: [
      // Compound assignments are assignments.
      { code: `token += ${S};`, errors: [byName("token")] },
      { code: `token ||= ${S};`, errors: [byName("token")] },
      { code: `token ??= ${S};`, errors: [byName("token")] },
      { code: `o.password += ${S};`, errors: [byName("password")] },
      { code: `o["password"] = ${S};`, errors: [byName("password")] },
      { code: `o!.password = ${S};`, errors: [byName("password")] },
      // Defaults in patterns.
      { code: `const [token = ${S}] = [];`, errors: [byName("token")] },
      { code: `const { a: secret = ${S} } = {};`, errors: [byName("secret")] },
      { code: `const { token } = { token: ${S} };`, errors: [byName("token")] },
      // Keys.
      { code: `const o = { [\`x\`]: 1, ["token"]: ${S} };`, errors: [byName("token")] },
      { code: `const o = { 'x-api-key': ${S} };`, errors: [byName("x-api-key")] },
      { code: `class A { static #secret = ${S}; }`, errors: [byName("secret")] },
      { code: `class A { "password" = ${S}; }`, errors: [byName("password")] },
      { code: `const o = { token: ${S} as unknown as string };`, errors: [byName("token")] },
      { code: `const token = (${S} as any)!;`, errors: [byName("token")] },
      { code: `export const token = ${S};`, errors: [byName("token")] },
      // Name normalization of §28.1: case and non-alphanumerics are ignored.
      { code: `const o = { "to_ken": ${S} };`, errors: [byName("to_ken")] },
      { code: `const o = { "T-O-K-E-N": ${S} };`, errors: [byName("T-O-K-E-N")] },
      { code: `const $token = ${S};`, errors: [byName("$token")] },
      { code: `const _secret = ${S};`, errors: [byName("_secret")] },
      { code: `const PASSWORD = ${S};`, errors: [byName("PASSWORD")] },
      { code: `const userPasswd = ${S};`, errors: [byName("userPasswd")] },
      // Accepted false positive: URLs under names such as tokenUrl.
      { code: `const tokenUrl = ${S};`, errors: [byName("tokenUrl")] },
      // Calls.
      { code: `token(${S});`, errors: [byName("token")] },
      { code: `a?.setToken(${S});`, errors: [byName("setToken")] },
      { code: `obj["setToken"](${S});`, errors: [byName("setToken")] },
      { code: `setToken(\`\${a}\`, ${S});`, errors: [byName("setToken")] },
      { code: `setItem(\`token\`, ${S});`, errors: [byName("token")] },
      { code: `setItem("token" as const, ${S});`, errors: [byName("token")] },
      // The previous argument has exactly the threshold entropy: it looks like a secret, so
      // the value is unnamed and only the first literal (named by the callee) is reported.
      {
        code: `setToken("aabbccddefghijkl", ${S});`,
        errors: [{ ...byName("setToken"), column: 10 }],
      },
      // Two secrets in one call: the second is unnamed because the first looks like one.
      { code: `setToken(${S}, ${S2});`, errors: [byName("setToken")] },
      // Several findings, in source order, each literal at most once.
      {
        code: `const token = ${S};\nconst secret = ${S2}; const password = ${S3};`,
        errors: [
          { ...byName("token"), line: 1, column: 15 },
          { ...byName("secret"), line: 2, column: 16 },
          { ...byName("password"), line: 2, column: 53 },
        ],
      },
      { code: `const a = ${S};\nconst token = ${S};`, errors: [{ ...byName("token"), line: 2 }] },
      // A pattern wins over the name and gives one finding.
      { code: `const token = ${str(JWT)};`, errors: [byPattern("JWT")] },
      { code: `const x = ${str(JWT_UNSIGNED)};`, errors: [byPattern("JWT")] },
      { code: `const x = [${str(JWT)}];`, errors: [byPattern("JWT")] },
      { code: `new Foo(${str(JWT)});`, errors: [byPattern("JWT")] },
      { code: `const o = { [${str(JWT)}]: 1 };`, errors: [byPattern("JWT")] },
      { code: `type T = ${str(JWT)};`, errors: [byPattern("JWT")] },
      { code: `const x = \`${JWT}\`;`, errors: [byPattern("JWT")] },
      { code: `const x = ${str("😀" + AWS_KEY)};`, errors: [byPattern("AWS access key ID")] },
      { code: `const x = ${str("k=" + AWS_KEY + "&")};`, errors: [byPattern("AWS access key ID")] },
      { code: `const x = ${str("AccountKey=ab")};`, errors: [byPattern("Azure storage key")] },
      { code: `const x = ${str(AWS_KEY)};`, errors: [byPattern("AWS access key ID")] },
      // Escapes: the value is what counts, not the source text.
      { code: 'const token = "k9Vq2Lm\\x5a7xR4pT8w";', errors: [byName("token")] },
      { code: "const token = `k9Vq2Lm\\u005a7xR4pT8w`;", errors: [byName("token")] },
      { code: "const token = `k9Vq2Lm\\u{5a}7xR4pT8w`;", errors: [byName("token")] },
      { code: 'const token = "k9Vq2Lm\\\nZ7xR4pT8w";', errors: [byName("token")] },
      // Astral code points count once: 12 distinct ones give 3.585 >= 3.5.
      { code: `const token = ${str(emoji(12))};`, errors: [byName("token")] },
      { code: `const token = ${str(loneSurrogates(12))};`, errors: [byName("token")] },
    ],
  });
});

/** Parses TypeScript for `Linter`. */
const typescriptParser = {
  meta: { name: "typescript-estree" },
  parseForESLint: (code: string) => ({
    ast: parse(code, { range: true, loc: true, tokens: true, comment: true }),
  }),
};

function lint(code: string) {
  return new Linter({ configType: "flat", cwd: process.cwd() }).verify(
    code,
    [
      {
        files: ["**/*.ts"],
        languageOptions: { parser: typescriptParser },
        linterOptions: { reportUnusedDisableDirectives: "off" },
        plugins: { atium: createPlugin({ "no-hardcoded-secret": noHardcodedSecret }) },
        rules: { "atium/no-hardcoded-secret": "error" },
      },
    ],
    "login.spec.ts",
  );
}

describe("no-hardcoded-secret: messages and cost", () => {
  it.each([
    { name: "named", code: `const token = ${S};`, secrets: [HIGH] },
    { name: "JWT", code: `const x = ${str(JWT)};`, secrets: [JWT] },
    { name: "AWS key", code: `const x = ${str(AWS_KEY)};`, secrets: [AWS_KEY] },
    { name: "name from callee", code: `setToken(${S}, ${S2});`, secrets: [HIGH, HIGH_2] },
    { name: "emoji", code: `const token = ${str(emoji(16))};`, secrets: [emoji(16)] },
  ])("never copies the value into the message ($name)", ({ code, secrets }) => {
    const messages = lint(code);

    expect(messages.length).toBeGreaterThan(0);
    for (const message of messages) {
      for (const secret of secrets) {
        expect(message.message).not.toContain(secret);
      }
    }
  });

  it.each([
    {
      name: "next line",
      code: `// eslint-disable-next-line atium/no-hardcoded-secret\nconst token = ${S};`,
      lines: [],
    },
    {
      name: "same line",
      code: `const token = ${S}; // eslint-disable-line atium/no-hardcoded-secret`,
      lines: [],
    },
    {
      name: "block, pattern and name",
      code: `/* eslint-disable atium/no-hardcoded-secret */\nconst token = ${S};\nconst x = ${str(JWT)};`,
      lines: [],
    },
    {
      name: "another rule does not hide it",
      code: `// eslint-disable-next-line no-console\nconst token = ${S};`,
      lines: [2],
    },
    {
      name: "only the next line is covered",
      code: `// eslint-disable-next-line atium/no-hardcoded-secret\nconst a = ${S2};\nconst token = ${S};`,
      lines: [3],
    },
  ])("honors eslint-disable comments ($name)", ({ code, lines }) => {
    expect(lint(code).map((m) => m.line)).toEqual(lines);
  });

  it("reports one finding per literal when the same value repeats", () => {
    const messages = lint(`const token = ${S};\nconst secret = ${S};`);

    expect(messages.map((m) => m.line)).toEqual([1, 2]);
  });

  it.each([
    { name: "a repeated symbol", value: "a".repeat(1_000_000) },
    { name: "a repeated AWS prefix", value: "AKIA".repeat(250_000) },
    { name: "a repeated JWT prefix", value: "eyJ-".repeat(250_000) },
    { name: "a long Azure-like value", value: `AccountKey=${"a".repeat(1_000_000)}` },
    { name: "many distinct code points", value: emoji(200).repeat(2_000) },
  ])("lints a 1M-character string in reasonable time ($name)", ({ value }) => {
    const start = performance.now();

    lint(`const token = ${str(value)};`);

    expect(performance.now() - start).toBeLessThan(5_000);
  });

  it("reports a huge high-entropy value under a secret name exactly once", () => {
    const value = Array.from({ length: 50_000 }, (_, i) =>
      String.fromCharCode(0x4e00 + (i % 90)),
    ).join("");

    const messages = lint(`const token = ${str(value)};`);

    expect(messages).toHaveLength(1);
  });

  it("reports nothing for an empty file or a file without string literals", () => {
    expect(lint("")).toEqual([]);
    expect(lint("const token = 1;")).toEqual([]);
  });
});
