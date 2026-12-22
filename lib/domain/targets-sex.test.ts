import { describe, expect, it } from "vitest";
import { flagsOffered } from "../onboarding/conditions";
import { validateRating } from "../consumption/rating";
import { basePerson } from "./fixtures";
import { calculateTargets } from "./targets";

const at = (sex: "female" | "male" | "other" | "undisclosed", more = {}) => calculateTargets({ ...basePerson, goal: "maintain", paceKgPerWeek: 0, sex, ...more });

describe("AC-GAP-03 calories for Other and Prefer not to say", () => {
  it("is the average of the female and male formulas", () => {
    const mid = (at("female").kcal + at("male").kcal) / 2;
    expect(at("other").kcal).toBeCloseTo(mid);
    expect(at("undisclosed").kcal).toBeCloseTo(mid);
  });
  it("keeps the higher of the two safety minimums", () => {
    const tiny = { weightKg: 35, heightCm: 140, ageYears: 70, activity: "sedentary" as const };
    expect(at("other", tiny).kcal).toBe(1500);
  });
  it("still offers the pregnancy questions, since it cannot be ruled out", () => {
    expect(flagsOffered("other", 30)).toEqual(["pregnant", "breastfeeding"]);
    expect(flagsOffered("undisclosed", 30)).toEqual(["pregnant", "breastfeeding"]);
    expect(flagsOffered("male", 30)).toEqual([]);
  });
});

describe("AC-GAP-04 cook stars", () => {
  const base = { taste: 4, quantity: "just_right", tags: [], comment: "" };
  it("are optional", () => {
    expect(validateRating(base)).toMatchObject({ ok: true, rating: { cookStars: null } });
  });
  it("are whole numbers from 1 to 5", () => {
    expect(validateRating({ ...base, cookStars: 5 })).toMatchObject({ ok: true, rating: { cookStars: 5 } });
    for (const bad of [0, 6, 2.5, "5"]) expect(validateRating({ ...base, cookStars: bad }).ok).toBe(false);
  });
});
