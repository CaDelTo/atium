import { ruleDocsUrl } from "@atium/core/pure";
import { parse } from "@typescript-eslint/typescript-estree";
import { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import { createRuleTester } from "../../test/rule-tester.js";
import {
  PLACEHOLDER_SECRET_WORDS,
  SECRET_MIN_ENTROPY,
  SECRET_NAME_FRAGMENTS,
  SECRET_PATTERN_IDS,
} from "../defaults.js";
import { createPlugin } from "../plugin.js";
import { noHardcodedSecret, RULE_HARDCODED_SECRET } from "./no-hardcoded-secret.js";

// Entropies follow 03-linter.md §11.3 (E2E012): H = log2(n) - (1/n)·Σ c·log2(c),
// over the n code points of the value and the count c of each distinct one.
// The threshold is 3.5 bits per character.

/** 16 distinct code points, each once: H = log2(16) = 4. */
const HIGH = "k9Vq2LmZ7xR4pT8w";
/** 16 distinct code points, each once, none shared with the name `saveToken`: H = 4. */
const HIGH_2 = "Hn3Jc6Yb1Fd5Gs0e";
/** 11 distinct code points: H = log2(11) = 3.459 < 3.5. */
const SHORT = "k9Vq2LmZ7xR";
/** 12 distinct code points: H = log2(12) = 3.585 ≥ 3.5. */
const TWELVE = "k9Vq2LmZ7xR4";
/** a..d twice (p = 1/8), e..l once (p = 1/16): H = 4·(1/8)·3 + 8·(1/16)·4 = 1.5 + 2 = 3.5, the threshold itself. */
const AT_THRESHOLD = "aabbccddefghijkl";
/** n = 23; e and r twice, the other 19 once: H = log2(23) - 4/23 = 4.524 - 0.174 = 4.350. */
const BEARER_HIGH = `Bearer ${HIGH}`;
/** n = 22; k twice, the other 20 once: H = log2(22) - 2/22 = 4.459 - 0.091 = 4.368. */
const TOKEN_HIGH = `token_${HIGH}`;

// Secrets are assembled from parts so that secret scanners do not flag this
// file. None of them is a real credential, and none contains a word of
// PLACEHOLDER_SECRET_WORDS.
const JWT = ["eyJhbGciOiJIUzI1NiJ9", "eyJzdWIiOiIxMjM0In0", "c2lnbmF0dXJl-_"].join(".");
/**
 * AKIA and 16 base32 characters. n = 20; A and K twice, the other 16 once:
 * H = log2(20) - 4/20 = 4.322 - 0.2 = 4.122, so it also passes by name.
 */
const AWS_KEY = ["AKIA", "Q7RZ3MXW5KVN2BLD"].join("");
/** AIza and 35 base64url characters (11 + 12 + 12). */
const GCP_KEY = ["AIza", "SyB3kQ9vXw2", "mN7pL4rT8jH1", "cZ6dF0gK5n_Y"].join("");
const AZURE_CONNECTION = [
  "DefaultEndpointsProtocol=https",
  "AccountName=qa",
  `AccountKey=${"a1+/".repeat(21)}ab==`,
  "EndpointSuffix=core.windows.net",
].join(";");

/** The access key ID of the AWS documentation, which ends in EXAMPLE. */
const AWS_DOCS_KEY = ["AKIA", "IOSFODNN7", "EXAMPLE"].join("");
const JWT_MOCK_SIGNATURE = ["eyJhbGciOiJIUzI1NiJ9", "eyJzdWIiOiIxMjM0In0", "mock-signature"].join(
  ".",
);

/** Labels of `data.pattern` for jwt, aws-key, gcp-key and azure-key. */
type PatternLabel = "JWT" | "AWS access key ID" | "Google Cloud API key" | "Azure storage key";

/** The source text of a string literal. */
const str = (value: string) => JSON.stringify(value);

/** A Playwright test file whose test body is `body`, one statement per line. */
const pw = (...body: readonly string[]) =>
  [
    'import { test, expect } from "@playwright/test";',
    "",
    'test("signs in", async ({ page }) => {',
    ...body.map((line) => `  ${line}`),
    "});",
  ].join("\n");

/** A Cypress spec, without imports, whose test body is `body`. */
const cy = (...body: readonly string[]) =>
  [
    'describe("login", () => {',
    '  it("signs in", () => {',
    ...body.map((line) => `    ${line}`),
    "  });",
    "});",
  ].join("\n");

/**
 * An expected report on the literal whose source text is `literal`. `data` is
 * left out only where 03-linter.md does not fix it.
 */
type Expected =
  | {
      readonly messageId: "secretValue";
      readonly data?: { readonly name: string };
      readonly literal: string;
    }
  | {
      readonly messageId: "secretPattern";
      readonly data?: { readonly pattern: PatternLabel };
      readonly literal: string;
    };

const byName = (name: string, literal: string): Expected => ({
  messageId: "secretValue",
  data: { name },
  literal,
});
const byPattern = (pattern: PatternLabel, literal: string): Expected => ({
  messageId: "secretPattern",
  data: { pattern },
  literal,
});

interface InvalidCase {
  readonly name: string;
  readonly code: string;
  readonly errors: readonly Expected[];
  /** Secrets in the code that no report may copy, besides the reported literals. */
  readonly alsoSecret?: readonly string[];
}

/** The value of a literal from its source text, without its quotes or backticks. */
const valueOf = (literal: string) => literal.slice(1, -1);

/** The position of the first occurrence of `literal` in `code`, 1-based as ESLint reports it. */
function at(code: string, literal: string) {
  const before = code.slice(0, code.indexOf(literal)).split("\n");
  const line = before.length;
  const column = (before.at(-1) ?? "").length + 1;
  return { line, column, endLine: line, endColumn: column + literal.length };
}

/** The source text of HIGH, the value of most cases. */
const S = str(HIGH);

/** A case with one `secretValue` report, whose `data.name` is the part of `title` before " ← ". */
const named = (title: string, code: string, literal = S): InvalidCase => ({
  name: title,
  code,
  errors: [byName(title.split(" ← ")[0] ?? title, literal)],
});

/** A case with one `secretPattern` report, labelled `pattern`, on the literal of `value`. */
const patterned = (
  title: string,
  code: string,
  { pattern, value }: { readonly pattern: PatternLabel; readonly value: string },
): InvalidCase => ({ name: title, code, errors: [byPattern(pattern, str(value))] });

const HEADER_WITH_JWT = ["Authorization: Bearer", JWT].join(" ");
const GCP_URL = ["https://maps.googleapis.com/maps/api/js?key=", GCP_KEY].join("");
const JWT_AND_AWS = [JWT, AWS_KEY].join(" ");

const FRAGMENT_NAMES =
  "password passwd secret token apiKey credential privateKey sessionId authorization".split(" ");

const INVALID: readonly InvalidCase[] = [
  // Every fragment of §11.3.1, as a variable name.
  ...FRAGMENT_NAMES.map((name) => named(`${name} ← variable`, pw(`const ${name} = ${S};`))),
  // Each position of a name (§11.3.1, "El nombre de un literal").
  named("secret ← assigned identifier", pw("let secret;", `secret = ${S};`)),
  named("password ← assigned member", pw(`config.password = ${S};`)),
  named(
    "apiKey ← assigned this.apiKey",
    pw("class Api {", `  setUp() { this.apiKey = ${S}; }`, "}"),
  ),
  named(
    "password ← object property",
    pw(`await page.request.post("/login", { data: { user: "qa", password: ${S} } });`),
  ),
  named("x-api-key ← string key", pw(`const headers = { "x-api-key": ${S} };`)),
  named("secret ← class property", pw("class LoginPage {", `  private secret = ${S};`, "}")),
  named(
    "password ← default parameter",
    pw(`function login(password = ${S}) {`, "  return password;", "}"),
  ),
  named("token ← destructuring default", pw(`const { token = ${S} } = process.env;`)),
  named(
    "token ← previous argument",
    pw(`await page.evaluate(() => localStorage.setItem("token", ${S}));`),
  ),
  named("#password ← previous argument", pw(`await page.fill("#password", ${S});`)),
  named("setApiKey ← called function", pw(`setApiKey(${S});`)),
  named("setPassword ← callee, identifier before", pw(`setPassword(user, ${S});`)),
  // The previous argument looks like a secret: the literal has no name, so only the first one is reported.
  {
    name: "saveToken ← callee; next literal unnamed",
    code: pw(`saveToken(${str(TOKEN_HIGH)}, ${str(HIGH_2)});`),
    errors: [byName("saveToken", str(TOKEN_HIGH))],
    alsoSecret: [HIGH_2],
  },
  {
    name: "JWT before a value: only the pattern",
    code: pw(`saveToken(${str(JWT)}, ${S});`),
    errors: [byPattern("JWT", str(JWT))],
    alsoSecret: [HIGH],
  },
  // TypeScript wrappers (§11.3.1).
  named("token ← as", pw(`const token = ${S} as string;`)),
  named("token ← satisfies", pw(`const token = ${S} satisfies string;`)),
  named("token ← type assertion", pw(`const token = <string>${S};`)),
  named("token ← non-null", pw(`const token = ${S}!;`)),
  named("password ← as const in a property", pw(`const user = { password: ${S} as const };`)),
  // Names compared as the redaction compares them (20-security-privacy.md §28.1).
  named("API_KEY ← variable", pw(`const API_KEY = ${S};`)),
  named("accessToken ← variable", pw(`const accessToken = ${S};`)),
  named("api-key² ← string key", pw(`const keys = { "api-key²": ${S} };`)),
  named(
    "Authorization ← bearer value",
    pw(`await page.setExtraHTTPHeaders({ Authorization: ${str(BEARER_HIGH)} });`),
    str(BEARER_HIGH),
  ),
  // Templates without ${} count as literals.
  named("token ← template", pw(`const token = \`${HIGH}\`;`), `\`${HIGH}\``),
  // Exact limits of the threshold.
  named(
    "token ← entropy exactly 3.5",
    pw(`const token = ${str(AT_THRESHOLD)};`),
    str(AT_THRESHOLD),
  ),
  named("token ← 12 distinct characters", pw(`const token = ${str(TWELVE)};`), str(TWELVE)),
  // Patterns (§11.3.1, D4), with no secret-like name.
  patterned("JWT in a header text", pw(`const header = ${str(HEADER_WITH_JWT)};`), {
    pattern: "JWT",
    value: HEADER_WITH_JWT,
  }),
  patterned("AWS key in an array", pw(`const values = [${str(AWS_KEY)}];`), {
    pattern: "AWS access key ID",
    value: AWS_KEY,
  }),
  patterned("GCP key in a URL", pw(`await page.goto(${str(GCP_URL)});`), {
    pattern: "Google Cloud API key",
    value: GCP_URL,
  }),
  patterned("Azure connection string", pw(`const connection = ${str(AZURE_CONNECTION)};`), {
    pattern: "Azure storage key",
    value: AZURE_CONNECTION,
  }),
  // A name and a pattern at once: one report, the pattern.
  patterned("AWS key with a secret name", pw(`const apiKey = ${str(AWS_KEY)};`), {
    pattern: "AWS access key ID",
    value: AWS_KEY,
  }),
  patterned("JWT with a secret name", pw(`const token = ${str(JWT)};`), {
    pattern: "JWT",
    value: JWT,
  }),
  // Two patterns in one literal: still one report. Which label wins is not in 03-linter.md.
  {
    name: "two patterns in one literal",
    code: pw(`const pair = ${str(JWT_AND_AWS)};`),
    errors: [{ messageId: "secretPattern", literal: str(JWT_AND_AWS) }],
  },
  // A private class field: whether data.name keeps the # is not in 03-linter.md.
  {
    name: "private class field",
    code: pw("class LoginPage {", `  #token = ${S};`, "}"),
    errors: [{ messageId: "secretValue", literal: S }],
  },
  // Cypress.
  named(
    "password ← variable (Cypress)",
    cy(`const password = ${S};`, 'cy.get("#password").type(password);'),
  ),
  named(
    "authToken ← previous argument (Cypress)",
    cy(`cy.window().then((win) => win.localStorage.setItem("authToken", ${S}));`),
  ),
  named(
    "x-api-key ← string key (Cypress)",
    cy(`cy.request({ url: "/api", headers: { "x-api-key": ${S} } });`),
  ),
  patterned("JWT (Cypress)", cy(`cy.request({ url: "/api", auth: { bearer: ${str(JWT)} } });`), {
    pattern: "JWT",
    value: JWT,
  }),
  patterned("AWS key (Cypress)", cy(`cy.task("upload", { accessKeyId: ${str(AWS_KEY)} });`), {
    pattern: "AWS access key ID",
    value: AWS_KEY,
  }),
];

// Entropy of HIGH followed by each word: every one stays ≥ 3.5, so only the
// word keeps it from being reported. Counts include HIGH's k, q, m, x, p, w, V, L, Z, R, T.
//   test:        n=20, t×2                    → log2(20) - 2/20 = 4.222
//   EXAMPLE:     n=23, E×2, L×2               → log2(23) - 4/23 = 4.350
//   Dummy:       n=21, m×3                    → log2(21) - 3·log2(3)/21 = 4.392 - 0.226 = 4.166
//   fake:        n=20, k×2                    → 4.222
//   MOCK:        n=20, all distinct           → log2(20) = 4.322
//   Sample:      n=22, m×2, p×2               → log2(22) - 4/22 = 4.278
//   placeholder: n=27, p×2, l×2, e×2          → log2(27) - 6/27 = 4.533
//   changeme:    n=24, e×2, m×2               → log2(24) - 4/24 = 4.418
//   latest:      n=22, t×2                    → log2(22) - 2/22 = 4.368 ("test" inside another word)
const PLACEHOLDER_VALUES = [
  "test",
  "EXAMPLE",
  "Dummy",
  "fake",
  "MOCK",
  "Sample",
  "placeholder",
  "changeme",
  "latest",
].map((word) => `${HIGH}${word}`);

const VALID: readonly { readonly name: string; readonly code: string }[] = [
  // The "no detecta" cases of §11.3: low entropy.
  { name: '"password123" (3.28)', code: pw('const password = "password123";') },
  { name: '"test" (1.5)', code: pw('const password = "test";') },
  { name: "11 distinct characters (3.459)", code: pw(`const password = ${str(SHORT)};`) },
  // Placeholder words, in any case, also inside another word.
  ...PLACEHOLDER_VALUES.map((value) => ({
    name: `placeholder word in ${value}`,
    code: pw(`const token = ${str(value)};`),
  })),
  // Placeholder words also silence the patterns.
  { name: "AWS documentation key with a name", code: pw(`const awsKey = ${str(AWS_DOCS_KEY)};`) },
  {
    name: "AWS documentation key without a name",
    code: pw(`const values = [${str(AWS_DOCS_KEY)}];`),
  },
  { name: "JWT with a mock signature", code: pw(`const token = ${str(JWT_MOCK_SIGNATURE)};`) },
  // Names outside the fragments of §11.3.1.
  ...["username", "author", "session", "cookie", "cardNumber", "cvv"].map((name) => ({
    name: `${name} is not a secret name`,
    code: pw(`const ${name} = ${S};`),
  })),
  {
    name: "² is kept, so passw²ord is not password",
    code: pw(`const keys = { "passw²ord": ${S} };`),
  },
  // High entropy with no name.
  { name: "array element", code: pw(`const tokens = [${S}];`) },
  { name: "test id", code: pw(`await expect(page.getByTestId(${S})).toBeVisible();`) },
  { name: "bearer value with no name", code: pw(`const values = [${str(BEARER_HIGH)}];`) },
  // A template with ${} is not analyzed.
  { name: "template with an expression", code: pw(["const token = `", HIGH, "${id}`;"].join("")) },
  // The bearer pattern is not used: a test title.
  {
    name: "test titled with bearer",
    code: 'import { test } from "@playwright/test";\ntest("rejects bearer tokens", async () => {});',
  },
  // The previous argument names the literal, over the called function.
  {
    name: "previous argument #email over saveToken",
    code: pw(`saveToken("#email", ${S});`),
  },
  // The previous argument looks like a secret, and auth is not a secret name.
  {
    name: "auth with a secret-like previous argument",
    code: pw(`auth(${str(TOKEN_HIGH)}, ${str(HIGH_2)});`),
  },
  // Accepted false negatives (§11.3.1): values typed in a field found by selector.
  {
    name: "Playwright field found by label",
    code: pw(`await page.getByLabel("Password").fill(${S});`),
  },
  { name: "Cypress field found by selector", code: cy(`cy.get("#password").type(${S});`) },
  {
    name: "bearer text in a Cypress assertion",
    code: cy('cy.get("[data-cy=error]").should("contain", "bearer tokens");'),
  },
];

describe("AC-1: no-hardcoded-secret", () => {
  it("AC-1: meta.docs carries the E2E012 catalog entry of §11.8, with no autofix or suggestion (passes with the stub; the red comes from the RuleTester cases)", () => {
    const { meta } = noHardcodedSecret;

    expect(RULE_HARDCODED_SECRET).toBe("E2E012");
    expect(meta.docs).toMatchObject({
      code: "E2E012",
      severity: "error",
      category: "maintainability",
      confidence: "medium",
      source: "rule",
      recommended: true,
    });
    expect(meta.docs?.url).toBe(ruleDocsUrl("E2E012"));
    expect(meta.fixable).toBeUndefined();
    expect(meta.hasSuggestions).toBeUndefined();
  });

  it("AC-1: the defaults hold the threshold, fragments, patterns and placeholder words of §11.3.1 (passes with the stub)", () => {
    expect(SECRET_MIN_ENTROPY).toBe(3.5);
    expect(SECRET_NAME_FRAGMENTS).toEqual(
      "password passwd secret token apikey credential privatekey sessionid authorization".split(
        " ",
      ),
    );
    expect(SECRET_PATTERN_IDS).toEqual(["jwt", "aws-key", "gcp-key", "azure-key"]);
    expect(PLACEHOLDER_SECRET_WORDS).toEqual(
      "test example dummy fake mock sample placeholder changeme".split(" "),
    );
  });

  createRuleTester().run("no-hardcoded-secret", noHardcodedSecret, {
    valid: VALID.map(({ name, code }) => ({ name: `AC-1: ${name}`, code })),
    invalid: INVALID.map(({ name, code, errors }) => ({
      name: `AC-1: ${name}`,
      code,
      output: null,
      errors: errors.map(({ literal, ...error }) => ({ ...error, ...at(code, literal) })),
    })),
  });
});

/** Parses TypeScript for `Linter`, as typescript-eslint does for a rule without type information. */
const typescriptParser = {
  meta: { name: "typescript-estree" },
  parseForESLint: (code: string) => ({
    ast: parse(code, { range: true, loc: true, tokens: true, comment: true }),
  }),
};

/** What the rule passed to `context.report`, without the node, which holds the value. */
interface Report {
  readonly messageId: string;
  readonly data: Readonly<Record<string, unknown>> | undefined;
}

/** Lints `code` as a TypeScript file and returns ESLint's messages and the rule's reports. */
function lint(code: string) {
  const reports: Report[] = [];
  const spied: typeof noHardcodedSecret = {
    ...noHardcodedSecret,
    create(context) {
      // ESLint freezes the context: a child object shadows `report` and reads the rest through the prototype.
      const spy = Object.create(context, {
        report: {
          value: (descriptor: Parameters<typeof context.report>[0]) => {
            reports.push({ messageId: descriptor.messageId, data: descriptor.data });
            context.report(descriptor);
          },
        },
      }) as typeof context;
      return noHardcodedSecret.create(spy);
    },
  };
  const linter = new Linter({ configType: "flat", cwd: process.cwd() });
  const messages = linter.verify(
    code,
    [
      {
        files: ["**/*.ts"],
        languageOptions: { parser: typescriptParser },
        plugins: { atium: createPlugin({ "no-hardcoded-secret": spied }) },
        rules: { "atium/no-hardcoded-secret": "error" },
      },
    ],
    "login.spec.ts",
  );
  return { messages, reports };
}

describe("AC-3: no-hardcoded-secret never copies the value", () => {
  it.each(INVALID)(
    "AC-3: neither the message nor the data of $name contain the literal",
    (testCase) => {
      const secrets = [
        ...testCase.errors.map(({ literal }) => valueOf(literal)),
        ...(testCase.alsoSecret ?? []),
      ];

      const { messages, reports } = lint(testCase.code);

      expect(messages.map(({ ruleId }) => ruleId)).toEqual(
        testCase.errors.map(() => "atium/no-hardcoded-secret"),
      );
      for (const { message } of messages) {
        for (const secret of secrets) {
          expect(message).not.toContain(secret);
        }
      }
      expect(reports.map(({ messageId }) => messageId)).toEqual(
        testCase.errors.map(({ messageId }) => messageId),
      );
      reports.forEach((report, index) => {
        const expected = testCase.errors[index];
        expect(Object.keys(report.data ?? {})).toEqual([
          report.messageId === "secretValue" ? "name" : "pattern",
        ]);
        if (expected?.data !== undefined) {
          expect(report.data).toEqual(expected.data);
        }
        for (const value of Object.values(report.data ?? {})) {
          for (const secret of secrets) {
            expect(String(value)).not.toContain(secret);
          }
        }
      });
    },
  );

  it("AC-3: a call whose first argument looks like a secret names the function and copies neither literal", () => {
    const { messages } = lint(pw(`saveToken(${str(TOKEN_HIGH)}, ${str(HIGH_2)});`));

    expect(messages.map(({ message }) => message)).toEqual([
      "`saveToken` holds a hardcoded value that looks like a secret. Read it from an environment variable or a secret store instead.",
    ]);
  });

  it("AC-3: auth(<secret-like>, <secret>) gives no message, so none copies either literal", () => {
    const { messages } = lint(pw(`auth(${str(TOKEN_HIGH)}, ${str(HIGH_2)});`));

    expect(messages).toEqual([]);
  });
});
