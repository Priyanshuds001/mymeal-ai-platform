import { describe, expect, it } from "vitest";
import { eatersFrom, type ProfileRow } from "./dish-eaters";

const p = (over: Partial<ProfileRow> = {}): ProfileRow => ({ id: "p1", name: "Asha", diet: "jain", conditions: [], unmapped_conditions: [], pregnant: false, breastfeeding: false, ...over });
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

describe("AC-SF-03 an allergy in the household's dislikes", () => {
  it("is checked for the person it is saved under", () => {
    const [e] = eatersFrom(day, [p()], [], [], [], "lunch", [{ profile_id: "p1", dislikes: ["peanut allergy"] }]);
    expect(e.allergies).toEqual(["peanut"]);
  });
});
