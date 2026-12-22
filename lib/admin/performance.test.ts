import { describe, expect, it } from "vitest";
import { cookFigures, flagFor, needsAttention, totals, type CookStats } from "./performance";

const cook = (over: Partial<CookStats> = {}): CookStats => ({
  cookId: "c1", name: "TEST cook", area: "Baner", due: 20, onTime: 19, asked: 10, declined: 0, tasteSum: 45, ratings: 10, issues: 0,
  safetyOpen: 0, late: 0, kinds: {}, ...over,
});

describe("AC-ADX-02 figures", () => {
  it("works out on time, rating and declined", () => {
    expect(cookFigures(cook({ declined: 1 }))).toMatchObject({ onTime: 95, rating: 4.5, declined: 10 });
  });
  it("shows no figure where there is no data", () => {
    expect(cookFigures(cook({ due: 0, onTime: 0, asked: 0, ratings: 0, tasteSum: 0 }))).toMatchObject({ onTime: null, rating: null, declined: null });
  });
  it("adds up the four totals from visits and ratings, not from each cook's percentage", () => {
    expect(totals([cook({ due: 30, onTime: 30, asked: 5, declined: 1 }), cook({ due: 10, onTime: 0, asked: 5, declined: 0 })]))
      .toEqual({ onTime: 75, rating: 4.5, ratings: 20, declined: 10 });
  });
});

describe("AC-ADX-03 flag, first match wins", () => {
  it.each([
    ["an open safety complaint", { safetyOpen: 1 }, "Act now"],
    ["on time under 80%", { onTime: 15 }, "Act now"],
    ["four issues", { issues: 4 }, "Act now"],
    ["two issues", { issues: 2 }, "Review"],
    ["on time under 90%", { onTime: 17 }, "Review"],
    ["one issue", { issues: 1 }, "Watch"],
    ["declined over 10%", { declined: 2 }, "Watch"],
    ["a top cook", { onTime: 20, tasteSum: 48 }, "Top"],
    ["nothing wrong", {}, "Good"],
  ])("%s", (_, over, flag) => {
    expect(flagFor(cook(over))).toBe(flag);
  });
  it("gives no flag under 5 visits unless there is a safety complaint", () => {
    expect(flagFor(cook({ due: 4, onTime: 0 }))).toBeNull();
    expect(flagFor(cook({ due: 0, onTime: 0, safetyOpen: 1 }))).toBe("Act now");
  });
});

describe("AC-ADX-04 needs attention", () => {
  it("lists act now before review, with the reasons in words", () => {
    const list = needsAttention([
      cook({ cookId: "good" }),
      cook({ cookId: "review", issues: 2, kinds: { food_quality: 2 } }),
      cook({ cookId: "act", onTime: 14, late: 6, safetyOpen: 1, issues: 1, kinds: { allergy_safety: 1 } }),
    ]);
    expect(list.map((c) => c.cookId)).toEqual(["act", "review"]);
    expect(list[0].reasons).toBe("An open safety complaint, late or missed 6 times in 30 days, 1 allergy or safety complaint.");
    expect(list[1].reasons).toBe("2 food quality complaints.");
  });
});
