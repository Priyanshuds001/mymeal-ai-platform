import { describe, expect, it } from "vitest";
import { parseAbout, parseDay, parseFood, parseTastes, parsePerson } from "./form";
import { aboutValues, dayValues, personValues, foodValues, formValues, tastesValues, first, has } from "./values";
import { holder, household, TODAY } from "./fixtures";

function toForm(v: Record<string, string[]>): FormData {
  const f = new FormData();
  for (const [k, xs] of Object.entries(v)) for (const x of xs) f.append(k, x);
  return f;
}

describe("saved answers come back into the form (AC-ONB-06)", () => {
  it("step 1 round-trips", () => {
    const m = holder({ birthDate: undefined, ageYears: 34 });
    expect(parseAbout(toForm(aboutValues(m, TODAY)))).toMatchObject({ sex: "female", ageYears: 34, heightCm: 165, weightKg: 68, targetWeightKg: 62, goal: "lose", pace: "steady" });
  });

  it("the age is worked out from the date of birth", () => {
    expect(first(aboutValues(holder(), TODAY), "ageYears")).toBe("34");
  });

  it("step 2 round-trips, including a weekly fast", () => {
    const m = holder({ fasting: [{ kind: "weekday", weekday: 3, type: "fruits_milk", rockSalt: true }] });
    const h = household([m], { mealsWanted: ["breakfast", "dinner"], visitWindows: ["morning", "any"] });
    const p = parseDay(toForm(dayValues(h, m)));
    expect(p.household).toEqual({ mealsWanted: ["breakfast", "dinner"], visitWindows: ["morning", "any"] });
    expect(p.member).toEqual({ activity: "moderate", fasting: m.fasting });
  });

  it("step 3 round-trips picked, typed and 'none' answers and the consent tick", () => {
    const m = holder({ allergies: [{ allergen: "peanut", severity: "moderate" }, { allergen: "milk", severity: "moderate" }], typedAllergies: ["kiwi"], conditions: ["diabetes"], typedConditions: ["gout"], pregnant: true, medicines: ["Iron"] });
    const r = parseFood(toForm(foodValues(m, true)));
    expect(r.consent).toBe(true);
    expect(r.member).toMatchObject({ diet: "vegetarian", allergiesDeclared: true, typedAllergies: ["kiwi"], conditions: ["diabetes"], typedConditions: ["gout"], pregnant: true, medicines: ["Iron"] });
    expect(r.member.allergies?.map((a) => a.allergen)).toEqual(["peanut", "milk"]);
  });

  it("an answered 'none' stays answered and an untouched question stays untouched", () => {
    expect(parseFood(toForm(foodValues(holder({ allergies: [], conditions: [] }), true))).member).toMatchObject({ allergiesDeclared: true, conditionsDeclared: true });
    expect(parseFood(toForm(foodValues(holder({ allergiesDeclared: false, allergies: [], conditionsDeclared: false, conditions: [] }), false))).member).toMatchObject({ allergiesDeclared: false, conditionsDeclared: false });
  });

  it("step 4 round-trips, with 'regular' oil shown as 'normal'", () => {
    const h = household([holder()], { cuisines: ["North Indian"], dislikes: ["Mushroom"], spice: "hot", oil: "regular", weeklyBudgetInr: 2500, equipment: ["Mixer"] });
    expect(first(tastesValues(h), "oil")).toBe("normal");
    expect(parseTastes(toForm(tastesValues(h)))).toEqual({ cuisines: ["North Indian"], dislikes: ["Mushroom"], spice: "hot", oil: "regular", weeklyBudgetInr: 2500, equipment: ["Mixer"] });
  });
});

describe("formValues", () => {
  it("echoes what was submitted so a refused form keeps its answers", () => {
    const f = toForm({ heightCm: ["20"], mealsWanted: ["lunch", "dinner"] });
    const v = formValues(f);
    expect(first(v, "heightCm")).toBe("20");
    expect(has(v, "mealsWanted", "dinner")).toBe(true);
    expect(has(v, "mealsWanted", "snack")).toBe(false);
  });
  it("never echoes anything but text", () => {
    const f = new FormData();
    f.append("photo", new Blob(["x"]), "x.txt");
    expect(formValues(f)).toEqual({});
  });
});

describe("one-off fasting dates (AC-ACC-16)", () => {
  it("round-trips picked dates, so saving the step does not delete them", () => {
    const m = holder({ fasting: [{ kind: "date", onDate: "2026-12-24", type: "upvas_food" }, { kind: "date", onDate: "2026-12-30", type: "upvas_food" }] });
    const h = household([m], { mealsWanted: ["lunch"], visitWindows: ["any"] });
    expect(parseDay(toForm(dayValues(h, m))).member.fasting).toEqual(m.fasting);
  });
});

describe("design gaps round trip (spec 015)", () => {
  it("AC-GAP-01 keeps work and exercise time when the step is saved again", () => {
    const m = holder({ workType: "desk", exerciseTime: "none" });
    const h = household([m], { mealsWanted: ["lunch"], visitWindows: ["any"] });
    expect(parseDay(toForm(dayValues(h, m))).member).toMatchObject({ workType: "desk", exerciseTime: "none" });
  });
  it("AC-GAP-02 keeps a person's tastes and meals when the person is saved again", () => {
    const m = holder({ cuisines: ["Bengali"], dislikes: ["okra"], spice: "mild", mealsAtHome: ["dinner"] });
    const h = household([m]);
    expect(parsePerson(toForm(personValues(m, h, true, "2026-12-22"))).member).toMatchObject({ cuisines: ["Bengali"], dislikes: ["okra"], spice: "mild", mealsAtHome: ["dinner"] });
  });
});
