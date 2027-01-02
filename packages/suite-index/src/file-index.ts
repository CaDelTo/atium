import { FRAMEWORKS } from "@atium/eslint-plugin/syntax";
import type { AssertionKind } from "@atium/eslint-plugin/syntax";
import { z } from "zod";

/**
 * Version of the {@link FileIndexSchema}. The cache of the index (v1-31) keys
 * its entries by it, so it changes with every change to the shape.
 */
export const FILE_INDEX_SCHEMA_VERSION = 2;

/** The kinds of assertion that `assertionOf` recognizes (03-linter.md §11.3.1). */
const ASSERTION_KINDS = ["expect", "chained", "custom"] as const satisfies readonly AssertionKind[];

const NameSchema = z.string().min(1);

/** A list of names or paths. */
const NamesSchema = z.array(NameSchema).readonly();

/** A place in the source: 1-based line and column, as in `Finding.location`. */
const PositionSchema = z
  .strictObject({
    /** 1-based line. */
    line: z.int().positive(),
    /** 1-based column. */
    column: z.int().positive(),
  })
  .readonly();

/** Where a node starts and ends. */
const RangeSchema = z
  .strictObject({
    /** First character of the node. */
    start: PositionSchema,
    /** Position just after the last character of the node. */
    end: PositionSchema,
  })
  .readonly();

/**
 * Level of a locator in the selector hierarchy (06-selector-advisor.md §14.1),
 * from 5, the most robust, to 1; `null` when it is not known.
 */
const LevelSchema = z.int().min(1).max(5).nullable();

/** A title path, outermost title first. */
const TitlesSchema = z.array(z.string()).readonly();

/** An action of a test, normalized for E2E013: its name and the level of its locator. */
const ActionSchema = z
  .strictObject({
    /** The method or command, such as `click` or `get`. */
    name: NameSchema,
    /**
     * Level of the nearest locator query in the chain of the action, the
     * action itself included (`cy.get` is both); `null` without one, as in
     * `page.goto()` or an action on a variable.
     */
    level: LevelSchema,
  })
  .readonly();

/** An assertion of a test. */
const AssertionSchema = z
  .strictObject({
    /** How it asserts. */
    kind: z.enum(ASSERTION_KINDS),
    /** The called name, such as `expect`, `should` or `verifyCart`. */
    name: NameSchema,
    /** Where the call starts. */
    location: PositionSchema,
  })
  .readonly();

/** A test of the file (03-linter.md §11.3.1). */
const TestSchema = z
  .strictObject({
    /** Titles of the describes that contain the test, and its own. */
    titlePath: TitlesSchema,
    /** The titles joined with `" › "`, as in the `testId`. */
    fullTitle: z.string(),
    /** Whether every title is static. */
    isStatic: z.boolean(),
    /** The declaring call. */
    range: RangeSchema,
    /** Actions in source order, those of its steps included. */
    actions: z.array(ActionSchema).readonly(),
    /** Assertions in source order. */
    assertions: z.array(AssertionSchema).readonly(),
    /**
     * Dotted names of the other calls, such as `login` or `loginPage.open`,
     * once each in order of first appearance; `helperCalls` has the ones to helpers.
     */
    calls: z.array(NameSchema).readonly(),
    /** Module `let`/`var` variables the test reads, sorted and once each (E2E008). */
    moduleReads: NamesSchema,
    /** Module `let`/`var` variables the test assigns, sorted and once each (E2E008). */
    moduleWrites: NamesSchema,
    /** Literal paths of the files the test reads, sorted and once each (E2E008). */
    fileReads: NamesSchema,
    /** Literal paths of the files the test writes, sorted and once each (E2E008). */
    fileWrites: NamesSchema,
  })
  .readonly();

/** A locator query anywhere in the file: tests, hooks, helpers or Page Objects. */
const LocatorSchema = z
  .strictObject({
    /** The method, such as `locator`, `getByRole`, `get` or `xpath`. */
    method: NameSchema,
    /** The framework whose syntax the call uses. */
    framework: z.enum(FRAMEWORKS),
    /**
     * The first argument, normalized with `normalizeSelector`; as written for a
     * `getBy*`, whose argument is a role, a text or a test id. `null` when it
     * is not a literal.
     */
    selector: z.string().nullable(),
    /** Level of the query. */
    level: LevelSchema,
    /** Where the call starts. */
    location: PositionSchema,
    /** Source text of the call, for the fingerprint of a finding on it (03-linter.md §11.5). */
    code: z.string().min(1),
    /** The `titlePath` of the test that contains it; `null` outside every test. */
    testTitlePath: TitlesSchema.nullable(),
  })
  .readonly();

/** A describe of the file, to give a finding outside every test its `titlePath` (#62, D2). */
const DescribeSchema = z
  .strictObject({
    /** Titles of the describes that contain it, and its own when it adds a level. */
    titlePath: TitlesSchema,
    /** The declaring call. */
    range: RangeSchema,
  })
  .readonly();

/** A module-level function, or a function member of a module-level class such as a Page Object. */
const HelperSchema = z
  .strictObject({
    /** The function or member name. */
    name: NameSchema,
    /** The class of a member; `null` for a function. */
    className: NameSchema.nullable(),
    /** Whether the module exports it; a member, whether it exports its class. */
    exported: z.boolean(),
    /** The declaration. */
    range: RangeSchema,
    /** How many assertions its body makes. */
    assertions: z.int().nonnegative(),
    /** Dotted names of its other calls, as in a test. */
    calls: NamesSchema,
  })
  .readonly();

/** A fixture: a key of the object of `X.extend({ … })`. */
const FixtureSchema = z
  .strictObject({
    /** The key. */
    name: NameSchema,
    /** Where the key starts. */
    location: PositionSchema,
  })
  .readonly();

/** A name an `import` declaration binds. */
const ImportBindingSchema = z
  .strictObject({
    /** The imported name: `default`, `*` for a namespace, or the exported name. */
    imported: NameSchema,
    /** The local name; it differs from `imported` with an alias. */
    local: NameSchema,
    /** Whether only its type is imported. */
    typeOnly: z.boolean(),
  })
  .readonly();

/** An `import` declaration. */
const ImportSchema = z
  .strictObject({
    /** The module specifier, as written. */
    source: z.string(),
    /** Whether the whole declaration is `import type`. */
    typeOnly: z.boolean(),
    /** The names it binds; empty for `import "./setup"`. */
    bindings: z.array(ImportBindingSchema).readonly(),
  })
  .readonly();

/** A name the module exports. */
const ExportSchema = z
  .strictObject({
    /** The exported name: `default`, `*` for `export * from`, or the name. */
    exported: NameSchema,
    /** The local name, or the name in `source` for a re-export; `null` when there is none. */
    local: NameSchema.nullable(),
    /** The module of a re-export; `null` otherwise. */
    source: z.string().nullable(),
    /** Whether only a type is exported. */
    typeOnly: z.boolean(),
  })
  .readonly();

/** What a call to a name of the module does, as in a test. */
const CALL_KINDS = ["helper", "action", "assertion"] as const;

/** A position in a list of the index. */
const ListPositionSchema = z.int().nonnegative();

/** A call on an imported name or on a function or class of the file (03-linter.md §11.4). */
const HelperCallSchema = z
  .strictObject({
    /**
     * The module-level name it goes to, such as `login`, `LoginPage` or
     * `pages.LoginPage`; `null` when it calls a helper that names cannot tell.
     */
    target: NameSchema.nullable(),
    /** What is called on the target, such as `open`; `null` in `login()` or without target. */
    member: NameSchema.nullable(),
    /** `action` and `assertion` are calls already counted as such, on a target. */
    kind: z.enum(CALL_KINDS),
    /** Position in `tests` of the innermost test whose callback contains it, if any. */
    test: ListPositionSchema.nullable(),
    /** Position in `helpers` of the helper whose body contains it, if any. */
    helper: ListPositionSchema.nullable(),
  })
  .readonly();

/**
 * What the cross-file rules need from one file (03-linter.md §11.4). Internal
 * and versioned: it is cached per file, so its shape changes only with a new
 * {@link FILE_INDEX_SCHEMA_VERSION}.
 */
export const FileIndexSchema = z
  .strictObject({
    /** See {@link FILE_INDEX_SCHEMA_VERSION}. */
    schemaVersion: z.literal(FILE_INDEX_SCHEMA_VERSION),
    /** The configured framework or the one its imports reveal; `null` when unknown. */
    framework: z.enum(FRAMEWORKS).nullable(),
    /** Tests in source order. */
    tests: z.array(TestSchema).readonly(),
    /** Locator queries in source order. */
    locators: z.array(LocatorSchema).readonly(),
    /** Describes in source order. */
    describes: z.array(DescribeSchema).readonly(),
    /** Helpers in source order. */
    helpers: z.array(HelperSchema).readonly(),
    /** Fixtures in source order. */
    fixtures: z.array(FixtureSchema).readonly(),
    /** `import` declarations in source order. */
    imports: z.array(ImportSchema).readonly(),
    /** Exported names in source order. */
    exports: z.array(ExportSchema).readonly(),
    /** Calls to helpers in source order, those of hooks and fixtures included. */
    helperCalls: z.array(HelperCallSchema).readonly(),
  })
  .readonly();

/** The index of one file. See {@link FileIndexSchema}. */
export type FileIndex = z.infer<typeof FileIndexSchema>;

/** A test of a {@link FileIndex}. */
export type IndexedTest = FileIndex["tests"][number];

/** A locator of a {@link FileIndex}. */
export type IndexedLocator = FileIndex["locators"][number];

/** A describe of a {@link FileIndex}. */
export type IndexedDescribe = FileIndex["describes"][number];

/** A helper of a {@link FileIndex}. */
export type IndexedHelper = FileIndex["helpers"][number];

/** A fixture of a {@link FileIndex}. */
export type IndexedFixture = FileIndex["fixtures"][number];

/** An `import` declaration of a {@link FileIndex}. */
export type IndexedImport = FileIndex["imports"][number];

/** An exported name of a {@link FileIndex}. */
export type IndexedExport = FileIndex["exports"][number];

/** A call to a helper in a {@link FileIndex}. */
export type IndexedHelperCall = FileIndex["helperCalls"][number];
