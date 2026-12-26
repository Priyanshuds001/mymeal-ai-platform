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

  it("MYAI-056 gives no calorie advice when the pace of someone losing or gaining weight is not known", () => {
    for (const goal of ["lose", "gain"] as const) {
      const r = recommend([{ ...man, body: { ...man.body!, goal, pace: null } }], day(1500, 110), []);
      expect(r.changes).toEqual([]);
      expect(r.byHand).toContain("A: not enough details to compare with a daily target.");
    }
    expect(recommend([{ ...man, body: { ...man.body!, goal: "maintain", pace: null } }], day(1500, 110), []).changes[0]).toContain("raise calories");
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

  it("MYAI-057 never suggests protein beside a kidney problem in the customer's words, or a condition it does not know", () => {
    for (const c of ["kidney", "CKD stage 4", "lupus"]) {
      const r = recommend([{ ...man, conditions: ["diabetes", c] }], day(1955, 40), []);
      expect(r.changes.join()).not.toContain("protein");
    }
    expect(recommend([{ ...man, conditions: ["diabetes"] }], day(1955, 40), []).changes.join()).toContain("protein");
  });

  it("points the dietitian at the dishes to look at first (AC-PLN-50)", () => {
    const eaters = [{ name: "A", kcal: 1955, protein: 112 }];
    const meals = [
      { date: "2026-01-01", dish: "Banana milk shake", lines: [{ name: "Banana", grams: 120 }, { name: "Milk", grams: 200 }], eaters },
      { date: "2026-01-02", dish: "Soya poha", lines: [{ name: "Soya chunks", grams: 25 }], eaters },
      { date: "2026-01-02", dish: "Tofu chaat", lines: [{ name: "Tofu", grams: 120 }], eaters },
    ];
    const r = recommend([{ ...man, conditions: ["diabetes"] }], meals, []);
    expect(r.byHand).toContain("A: look first at Banana milk shake (banana).");
    expect(r.byHand).toContain("A: soya is in more than one meal on 1 day.");
    expect(recommend([man], meals.slice(0, 1), []).byHand).toEqual([]);
    expect(recommend([{ ...man, breastfeeding: true }], day(1955, 112), []).byHand.join(" ")).toContain("does not include the extra food needed when breastfeeding");
  });

  it("never says good for a medical case or missing details", () => {
    expect(recommend([{ ...man, conditions: ["diabetes"] }], day(1955, 112), []).verdict).toBe("check");
    expect(recommend([{ ...man, body: undefined }], day(1955, 112), []).verdict).toBe("check");
  });
});
