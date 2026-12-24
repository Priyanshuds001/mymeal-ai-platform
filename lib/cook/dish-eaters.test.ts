import { describe, expect, it } from "vitest";
import { checkDish, suggestDishes } from "./dish-check";
import { eatersFrom, type ProfileRow } from "./dish-eaters";

const p = (over: Partial<ProfileRow> = {}): ProfileRow => ({ id: "p1", name: "Asha", diet: "jain", conditions: [], unmapped_conditions: [], pregnant: false, breastfeeding: false, birth_date: null, age_years: 30, ...over });
const day = "2026-12-22"; // a Tuesday

describe("AC-CKR-11 the people a dish is checked for", () => {
  it("separates confirmed allergies from ones still to be matched, and reads today's fast", () => {
    const [e] = eatersFrom(day, [p()], [{ profile_id: "p1", allergen: "peanut", confirmed: true }, { profile_id: "p1", allergen: "drumstick", confirmed: false }],
      [{ profile_id: "p1", kind: "weekday", on_date: null, weekday: 1, fasting_type: "upvas_food", status: "active" }], []);
    expect(e).toMatchObject({ allergies: ["peanut"], unmappedAllergies: ["drumstick"], fastingToday: "upvas_food", needsReview: false });
  });
  it("ignores a fast that is cancelled or for another day", () => {
    const [e] = eatersFrom(day, [p()], [], [
      { profile_id: "p1", kind: "date", on_date: day, weekday: null, fasting_type: "upvas_food", status: "cancelled" },
      { profile_id: "p1", kind: "date", on_date: "2026-12-23", weekday: null, fasting_type: "upvas_food", status: "active" },
    ], []);
    expect(e.fastingToday).toBeUndefined();
  });
  it("cannot clear a condition, a pregnancy or withdrawn consent", () => {
    expect(eatersFrom(day, [p({ conditions: ["diabetes"] })], [], [], [])[0].needsReview).toBe(true);
    expect(eatersFrom(day, [p({ pregnant: true })], [], [], [])[0].needsReview).toBe(true);
    expect(eatersFrom(day, [p()], [], [], [{ profile_id: "p1", action: "given", seq: 1 }, { profile_id: "p1", action: "withdrawn", seq: 2 }])[0].needsReview).toBe(true);
  });
});

describe("AC-CKR-11, AC-GATE-02 a home with a child", () => {
  const review = (over: Partial<ProfileRow>) => eatersFrom(day, [p(over)], [], [], [])[0].needsReview;
  it("needs a dietitian, by date of birth or by age", () => {
    expect(review({ age_years: 17 })).toBe(true);
    expect(review({ age_years: 0 })).toBe(true);
    expect(review({ age_years: 18 })).toBe(false);
    expect(review({ birth_date: "2008-12-23", age_years: null })).toBe(true); // 18 the day after this meal
    expect(review({ birth_date: "2008-12-22", age_years: null })).toBe(false);
  });
  it("uses the date of birth when a typed age is out of date", () => expect(review({ birth_date: "2020-01-01", age_years: 40 })).toBe(true));
  it("treats an age that is missing or cannot be read as a child's", () => {
    expect(review({ age_years: null })).toBe(true);
    expect(review({ birth_date: "2030-01-01" })).toBe(true);
  });
  it("gets no dish ideas and clears no dish for anyone, but an allergy is still refused", () => {
    const home = eatersFrom(day, [p({ diet: "non_vegetarian" }), p({ id: "p2", name: "Aarav", diet: "non_vegetarian", age_years: 6 })], [{ profile_id: "p2", allergen: "peanut", confirmed: true }], [], []);
    expect(suggestDishes("breakfast", home, { turn: 0 })).toEqual([]);
    expect(suggestDishes("breakfast", home.slice(0, 1), { turn: 0 })).not.toEqual([]);
    expect(checkDish("Vegetable upma", home)?.map((r) => [r.ok, r.reason])).toEqual([[null, null], [null, null]]);
    expect(checkDish("Poha with peanuts", home)?.[1]).toMatchObject({ ok: false });
  });
});

describe("AC-SF-03 an allergy in the household's dislikes", () => {
  it("is checked for the person it is saved under", () => {
    const [e] = eatersFrom(day, [p()], [], [], [], "lunch", [{ profile_id: "p1", dislikes: ["peanut allergy"] }]);
    expect(e.allergies).toEqual(["peanut"]);
  });
});
