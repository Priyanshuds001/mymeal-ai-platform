import { describe, expect, it } from "vitest";
import { missingToServe, readyCount } from "./visit";

describe("AC-COOK-19 what is still to confirm is counted", () => {
  it("counts only the ticks that belong to the list", () => {
    expect(readyCount(["a", "b", "c"], ["a", "c", "x"])).toEqual({ done: 2, total: 3, left: 1 });
  });
});

describe("AC-COOK-38 finishing needs served, portions and a clean kitchen", () => {
  it("names what is missing", () => {
    expect(missingToServe(["served"])).toEqual(["the portions", "the clean kitchen"]);
    expect(missingToServe(["served", "portions", "kitchen"])).toEqual([]);
  });
});
