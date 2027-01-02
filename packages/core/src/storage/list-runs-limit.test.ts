import { describe, expect, it } from "vitest";
import { LIST_RUNS_MAX_LIMIT } from "../defaults.js";
import { InMemoryStorage } from "../testing/in-memory-storage.js";
import { parseListRunsQuery } from "./list-runs-query.js";

const TOO_MANY = new RangeError("listRuns limit must be an integer from 1 to 500, got 501.");

describe("the largest limit of listRuns", () => {
  it("AC-1: is 500", () => {
    expect(LIST_RUNS_MAX_LIMIT).toBe(500);
  });

  it("AC-1: makes parseListRunsQuery reject 501, naming the range and the value", () => {
    expect(() => parseListRunsQuery({ limit: 501 })).toThrow(TOO_MANY);
  });

  it("AC-1: makes InMemoryStorage reject 501", async () => {
    const storage = new InMemoryStorage();

    await expect(storage.listRuns({ limit: 501 })).rejects.toThrow(TOO_MANY);
  });

  it("AC-1: makes InMemoryStorage reject 501 after close", async () => {
    const storage = new InMemoryStorage();
    await storage.close();

    await expect(storage.listRuns({ limit: 501 })).rejects.toThrow(TOO_MANY);
  });
});
