import { describe, expect, it } from "vitest";
import { missingToServe, readyCount, amount, clock, nextVisit, portions } from "./visit";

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

describe("showing a visit from the database", () => {
  it("writes a person's portion to one decimal", () => {
    expect(portions(1.373489010989011)).toBe("1.4 portions");
    expect(portions(1)).toBe("1 portion");
    expect(portions(0.96)).toBe("1 portion");
  });
  it("writes clock times and amounts the way the boards do", () => {
    expect([clock("11:00:00"), clock("18:30:00"), clock("00:05:00"), clock("12:00:00")]).toEqual(["11:00 am", "6:30 pm", "12:05 am", "12:00 pm"]);
    expect([amount(300), amount(1200), amount(1000)]).toEqual(["300 g", "1.2 kg", "1 kg"]);
  });
  it("AC-COOK-15 picks the first meal still to be served", () => {
    const v = (mealId: string, status: string) => ({ mealId, status });
    expect(nextVisit([v("a", "served"), v("b", "skipped"), v("c", "scheduled")])?.mealId).toBe("c");
    expect(nextVisit([v("a", "served")])).toBeUndefined();
  });
});
