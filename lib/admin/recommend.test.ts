import { describe, expect, it } from "vitest";
import { recommend, type ReviewPerson } from "./recommend";

// 30 year old man, 170 cm, 70 kg, moderately active, losing 0.5 kg a week: 1,957 kcal and 112 g protein
const man: ReviewPerson = {
  name: "A", ageYears: 30, conditions: [], medicines: [], pregnant: false, breastfeeding: false,
  body: { sex: "male", heightCm: 170, weightKg: 70, activity: "moderate", goal: "lose", pace: 0.5 },
};
const day = (kcal: number, protein: number) => [{ date: "2026-01-01", eaters: [{ name: "A", kcal, protein }] }];

describe("plan review recommendation", () => {
  it("says good when the day is near both targets", () => {
    expect(recommend([man], day(1955, 110), [])).toEqual({ verdict: "good", changes: [], byHand: [] });
  });

  it("asks for protein when the plan falls short", () => {
    const r = recommend([man], day(1955, 69), []);
    expect(r.verdict).toBe("changes");
    expect(r.changes).toEqual([expect.stringContaining("add about 43 g of protein a day (plan 69 g, target 112 g)")]);
  });

  it("asks for calories and for a blocked ingredient to be replaced", () => {
    const r = recommend([man], day(2400, 120), ["peanut", "peanut"]);
    expect(r.changes).toHaveLength(2);
    expect(r.changes[0]).toContain("Replace peanut");
    expect(r.changes[1]).toContain("lower calories");
  });

  it("compares a lunch and dinner plan with the share of the day those meals carry (AC-PLN-49)", () => {
    const two = (kcal: number, protein: number) => ["lunch", "dinner"].map((meal) => ({ date: "2026-01-01", meal, eaters: [{ name: "A", kcal: kcal / 2, protein: protein / 2 }] }));
    expect(recommend([man], two(1174, 67), [])).toEqual({ verdict: "good", changes: [], byHand: [] });
    expect(recommend([man], two(1174, 40), []).changes).toEqual([expect.stringContaining("(plan 40 g, target 67 g for these meals)")]);
    expect(recommend([man], two(1957, 112), []).changes[0]).toContain("lower calories by about 783 a day");
  });

  it("never says good for a medical case or missing details", () => {
    expect(recommend([{ ...man, conditions: ["diabetes"] }], day(1955, 112), []).verdict).toBe("check");
    expect(recommend([{ ...man, body: undefined }], day(1955, 112), []).verdict).toBe("check");
  });
});
