import { describe, expect, it } from "vitest";
import { parseAbout, parseDay, parseFood, parseTastes } from "./form";
import { formLikeFrom } from "./form-like";
import { child, holder, household, TODAY } from "./fixtures";
import { aboutValues, dayValues, foodValues, tastesValues } from "./values";

describe("a form built from the app's field values (AC-NAT-07)", () => {
  it("get gives the first value, or null when there is none", () => {
    const f = formLikeFrom({ sex: ["female"], goal: [], note: ["a", "b"] });
    expect(f.get("sex")).toBe("female");
    expect(f.get("goal")).toBeNull();
    expect(f.get("missing")).toBeNull();
    expect(f.get("note")).toBe("a");
  });

  it("getAll gives every value, and an empty list for a missing field", () => {
    const f = formLikeFrom({ meals: ["breakfast", "dinner"] });
    expect(f.getAll("meals")).toEqual(["breakfast", "dinner"]);
    expect(f.getAll("nothing")).toEqual([]);
  });

  it("has is true for a field with a value, even an empty text one, and false for an unticked or missing one", () => {
    const f = formLikeFrom({ dislikes: [""], consent: [], sex: ["male"] });
    expect(f.has("dislikes")).toBe(true);
    expect(f.has("sex")).toBe(true);
    expect(f.has("consent")).toBe(false);
    expect(f.has("never")).toBe(false);
  });

  it("does not let a field called toString or __proto__ reach the object's own methods", () => {
    const f = formLikeFrom({});
    expect(f.has("toString")).toBe(false);
    expect(f.get("__proto__")).toBeNull();
    expect(f.getAll("constructor")).toEqual([]);
  });

  it("round-trips the about-you answers through the same parsers the web uses", () => {
    const m = holder({ sex: "female", ageYears: 34, heightCm: 160, weightKg: 64, targetWeightKg: 58, goal: "lose", pace: "steady" });
    expect(parseAbout(formLikeFrom(aboutValues(m, TODAY)))).toMatchObject({ sex: "female", ageYears: 34, heightCm: 160, weightKg: 64, targetWeightKg: 58, goal: "lose", pace: "steady" });
  });

  it("round-trips the day answers", () => {
    const m = holder({ activity: "light", fasting: [{ kind: "weekday", weekday: 2, type: "upvas_food", rockSalt: true }] });
    const h = household([m], { mealsWanted: ["breakfast", "dinner"], visitWindows: ["morning"] });
    const p = parseDay(formLikeFrom(dayValues(h, m)));
    expect(p.member.activity).toBe("light");
    expect(p.member.fasting).toEqual([{ kind: "weekday", weekday: 2, type: "upvas_food", rockSalt: true }]);
    expect(p.household).toEqual({ mealsWanted: ["breakfast", "dinner"], visitWindows: ["morning"] });
  });

  it("round-trips the food answers, including 'none' and a ticked consent", () => {
    const m = holder({ diet: "vegetarian", allergiesDeclared: true, allergies: [{ allergen: "peanut", severity: "moderate" }], conditionsDeclared: true, conditions: [] });
    const p = parseFood(formLikeFrom(foodValues(m, true)));
    expect(p.consent).toBe(true);
    expect(p.member.diet).toBe("vegetarian");
    expect(p.member.allergiesDeclared).toBe(true);
    expect(p.member.allergies).toEqual([{ allergen: "peanut", severity: "moderate" }]);
    expect(p.member.conditionsDeclared).toBe(true);
    expect(p.member.conditions).toEqual([]);
    expect(parseFood(formLikeFrom(foodValues(m, false))).consent).toBe(false);
  });

  it("round-trips the tastes answers", () => {
    const h = household([holder(), child()], { cuisines: ["North Indian"], dislikes: ["bitter gourd"], spice: "mild", oil: "low", weeklyBudgetInr: 3000, equipment: ["Gas stove"] });
    expect(parseTastes(formLikeFrom(tastesValues(h)))).toEqual({ cuisines: ["North Indian"], dislikes: ["bitter gourd"], spice: "mild", oil: "low", weeklyBudgetInr: 3000, equipment: ["Gas stove"] });
  });
});
