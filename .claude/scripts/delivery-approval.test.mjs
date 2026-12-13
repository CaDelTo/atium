// Run with `pnpm test:claude` (part of `pnpm verify`).
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { markContent, readApproval } from "./delivery-approval.mjs";

const SHA = "0123456789abcdef0123456789abcdef01234567";

describe("markContent", () => {
  it("records the issue and the full SHA on one line", () => {
    assert.equal(markContent("52", SHA), `52 ${SHA}\n`);
  });

  it("rejects anything that is not an issue number or a full SHA", () => {
    assert.throws(() => markContent("#52", SHA));
    assert.throws(() => markContent("52", "abc123"));
  });
});

describe("readApproval", () => {
  it("returns the approved commit when the mark matches the branch", () => {
    assert.deepEqual(readApproval(markContent("52", SHA), "feat/52-hard-wait-rule"), { sha: SHA });
  });

  it("stops delivery when there is no mark", () => {
    assert.match(readApproval(undefined, "feat/52-x").problem, /has not approved/);
  });

  it("stops delivery when the mark is for another issue", () => {
    assert.match(readApproval(markContent("51", SHA), "feat/52-x").problem, /is for #51/);
  });

  it("stops delivery when the mark is malformed", () => {
    assert.match(readApproval("garbage", "feat/52-x").problem, /malformed/);
  });
});
