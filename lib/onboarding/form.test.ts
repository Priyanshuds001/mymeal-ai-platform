import { describe, expect, it } from "vitest";
import { parseAbout, parseDay, parseFood, parseTastes, parsePerson } from "./form";

function fd(entries: Record<string, string | string[]>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) for (const x of Array.isArray(v) ? v : [v]) f.append(k, x);
  return f;
}

describe("parseAbout (step 1)", () => {
  it("reads numbers, sex, goal and pace", () => {
    const p = parseAbout(fd({ sex: "female", ageYears: "34", heightCm: "165", weightKg: "68", targetWeightKg: "62", goal: "lose", pace: "steady" }));
    expect(p).toEqual({ sex: "female", ageYears: 34, heightCm: 165, weightKg: 68, targetWeightKg: 62, goal: "lose", pace: "steady" });
  });
  it("leaves out empty fields so they are reported as missing, not as zero", () => {
    const p = parseAbout(fd({ sex: "male", ageYears: "", heightCm: "", weightKg: "70", targetWeightKg: "", goal: "maintain", pace: "" }));
    expect(p).toEqual({ sex: "male", weightKg: 70, goal: "maintain" });
  });
  it("keeps text that is not a number as NaN so the rules refuse it", () => {
    expect(Number.isNaN(parseAbout(fd({ heightCm: "tall" })).heightCm)).toBe(true);
  });
  it("ignores unknown choices instead of passing them on", () => {
    expect(parseAbout(fd({ sex: "robot", goal: "become-a-giant" }))).toEqual({});
  });
});

describe("parseDay (step 2)", () => {
  it("reads activity, meals, visit windows and a weekly fast", () => {
    const p = parseDay(fd({ activity: "moderate", mealsWanted: ["breakfast", "dinner"], visitWindows: ["morning"], fastMode: "weekly", fastWeekdays: ["0", "3"], fastType: "upvas_food", rockSalt: "on" }));
    expect(p.member.activity).toBe("moderate");
    expect(p.household.mealsWanted).toEqual(["breakfast", "dinner"]);
    expect(p.household.visitWindows).toEqual(["morning"]);
    expect(p.member.fasting).toEqual([
      { kind: "weekday", weekday: 0, type: "upvas_food", rockSalt: true },
      { kind: "weekday", weekday: 3, type: "upvas_food", rockSalt: true },
    ]);
  });
  it("'Not regularly' clears fasting", () => {
    expect(parseDay(fd({ activity: "light", mealsWanted: ["lunch"], visitWindows: ["any"], fastMode: "none" })).member.fasting).toEqual([]);
  });
  it("drops meals and windows it does not know", () => {
    const p = parseDay(fd({ activity: "light", mealsWanted: ["lunch", "brunch"], visitWindows: ["night", "any"], fastMode: "none" }));
    expect(p.household.mealsWanted).toEqual(["lunch"]);
    expect(p.household.visitWindows).toEqual(["any"]);
  });
  it("a weekly fast with no day chosen keeps an empty list so nothing is invented", () => {
    expect(parseDay(fd({ activity: "light", mealsWanted: ["lunch"], visitWindows: ["any"], fastMode: "weekly", fastType: "fruits_milk" })).member.fasting).toEqual([]);
  });
});

describe("parseFood (step 3)", () => {
  it("maps picked and typed allergies and marks the question answered", () => {
    const r = parseFood(fd({ diet: "vegetarian", allergyPicks: ["Peanuts", "Dairy"], allergyTyped: "kiwi, Cashew", conditionPicks: "None", consent: "on" }));
    expect(r.consent).toBe(true);
    expect(r.member.diet).toBe("vegetarian");
    expect(r.member.allergiesDeclared).toBe(true);
    expect(r.member.allergies).toEqual([
      { allergen: "peanut", severity: "moderate" },
      { allergen: "milk", severity: "moderate" },
      { allergen: "tree_nut", severity: "moderate" },
    ]);
    expect(r.member.typedAllergies).toEqual(["kiwi"]);
    expect(r.member.conditionsDeclared).toBe(true);
    expect(r.member.conditions).toEqual([]);
  });
  it("'Both veg and non-veg' is stored as non-vegetarian", () => {
    expect(parseFood(fd({ diet: "both", allergyNone: "on", conditionPicks: "None" })).member.diet).toBe("non_vegetarian");
  });
  it("an allergy question left untouched is not answered (AC-ONB-04)", () => {
    const r = parseFood(fd({ diet: "vegan", conditionPicks: "None" }));
    expect(r.member.allergiesDeclared).toBe(false);
    expect(r.consent).toBe(false);
  });
  it("'None' for allergies is an answer", () => {
    const r = parseFood(fd({ diet: "vegan", allergyNone: "on", conditionPicks: "None" }));
    expect(r.member.allergiesDeclared).toBe(true);
    expect(r.member.allergies).toEqual([]);
  });
  it("conditions: known ones are mapped, unknown typed ones are kept as text, pregnancy sets a flag", () => {
    const r = parseFood(fd({ diet: "jain", allergyNone: "on", conditionPicks: ["Diabetes", "Pregnancy"], conditionTyped: "gout" }));
    expect(r.member.conditions).toEqual(["diabetes"]);
    expect(r.member.typedConditions).toEqual(["gout"]);
    expect(r.member.pregnant).toBe(true);
  });
  it("medicines are split on commas and new lines", () => {
    expect(parseFood(fd({ diet: "vegan", allergyNone: "on", conditionPicks: "None", medicines: "Metformin, Vitamin D\nIron" })).member.medicines).toEqual(["Metformin", "Vitamin D", "Iron"]);
  });
  it("a typed entry that looks like a prototype key stays plain text", () => {
    const r = parseFood(fd({ diet: "vegan", allergyTyped: "constructor", conditionPicks: "None" }));
    expect(r.member.typedAllergies).toEqual(["constructor"]);
  });
});

describe("parseTastes (step 4)", () => {
  it("reads cuisines, dislikes, spice, oil, budget and equipment", () => {
    const p = parseTastes(fd({ cuisines: ["North Indian", "Gujarati"], dislikes: "Bitter gourd, Mushroom", spice: "hot", oil: "low", weeklyBudgetInr: "2500", equipment: ["Gas stove", "Mixer"] }));
    expect(p).toEqual({ cuisines: ["North Indian", "Gujarati"], dislikes: ["Bitter gourd", "Mushroom"], spice: "hot", oil: "low", weeklyBudgetInr: 2500, equipment: ["Gas stove", "Mixer"] });
  });
  it("an empty budget means no limit", () => {
    expect(parseTastes(fd({ cuisines: "North Indian", weeklyBudgetInr: "" })).weeklyBudgetInr).toBeNull();
  });
  it("'Normal' oil is stored as regular", () => {
    expect(parseTastes(fd({ cuisines: "North Indian", oil: "normal" })).oil).toBe("regular");
  });
});

describe("parsePerson (add a person)", () => {
  it("needs a name and relation and reads the same fields as the account holder", () => {
    const p = parsePerson(fd({ name: " Aarav ", relation: "child", sex: "male", ageYears: "8", heightCm: "128", weightKg: "26", goal: "healthy_growth", activity: "light" }));
    expect(p.name).toBe("Aarav");
    expect(p.relation).toBe("child");
    expect(p.member).toMatchObject({ sex: "male", ageYears: 8, heightCm: 128, weightKg: 26, goal: "healthy_growth", activity: "light" });
  });
  it("AC-ONB-38 the date of birth wins over a typed age", () => {
    const { member } = parsePerson(fd({ name: "A", relation: "child", birthDate: "14/03/2019", ageYears: "3" }));
    expect(member.birthDate).toBe("2019-03-14");
    expect(member).not.toHaveProperty("ageYears");
  });
  it("refuses 'self' as a relation: the account holder is not added here", () => {
    expect(parsePerson(fd({ name: "X", relation: "self" })).relation).toBeUndefined();
  });
  it("reads meals at home and the packed lunch flag", () => {
    expect(parsePerson(fd({ name: "A", relation: "child", packedLunch: "on" })).member.packedLunch).toBe(true);
  });
});

describe("parseDay with picked fasting dates (AC-ACC-16)", () => {
  it("reads each real date once and drops anything that is not a date", () => {
    const p = parseDay(fd({ activity: "light", mealsWanted: ["lunch"], visitWindows: ["any"], fastMode: "date", fastDates: ["2026-12-24", "2026-12-24", "soon", "2026-02-30"], fastType: "fruits_milk" }));
    expect(p.member.fasting).toEqual([{ kind: "date", onDate: "2026-12-24", type: "fruits_milk" }]);
  });
});

describe("design gaps (spec 015)", () => {
  it("AC-GAP-01 reads work and exercise time, and leaves unknown words out", () => {
    const p = parseDay(fd({ activity: "light", mealsWanted: ["lunch"], visitWindows: ["any"], fastMode: "none", workType: "shift", exerciseTime: "evening" }));
    expect(p.member).toMatchObject({ workType: "shift", exerciseTime: "evening" });
    expect(parseDay(fd({ workType: "astronaut" })).member).not.toHaveProperty("workType");
  });
  it("AC-GAP-02 reads a person's own tastes and meals at home, and an emptied list stays emptied", () => {
    const p = parsePerson(fd({ name: "Rohan", relation: "spouse", cuisines: ["Bengali"], dislikes: "okra, karela", spice: "hot", mealsAtHome: ["dinner", "brunch"] }));
    expect(p.member).toMatchObject({ cuisines: ["Bengali"], dislikes: ["okra", "karela"], spice: "hot", mealsAtHome: ["dinner"] });
    expect(parsePerson(fd({ name: "Rohan", relation: "spouse", dislikes: "" })).member).toMatchObject({ cuisines: [], dislikes: [], mealsAtHome: [] });
    expect(parsePerson(fd({ name: "Rohan", relation: "spouse" })).member).not.toHaveProperty("cuisines");
  });
  it("AC-GAP-03 accepts Other and Prefer not to say", () => {
    expect(parseAbout(fd({ sex: "other" })).sex).toBe("other");
    expect(parseAbout(fd({ sex: "undisclosed" })).sex).toBe("undisclosed");
  });
});

describe("audit fixes: emptying an answer is saved", () => {
  const person = (extra: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ name: "A", relation: "child", diet: "vegetarian", allergyNone: "on", allergyTyped: "", conditionTyped: "", ...extra })) f.append(k, v);
    return parsePerson(f).member;
  };
  it("AC-ONB-06 an emptied typed allergy or condition is sent as an empty list, so the old value goes", () => {
    expect(person({})).toMatchObject({ typedAllergies: [], typedConditions: [] });
  });
  it("AC-ONB-06 an unticked packed lunch is saved as no", () => {
    expect(person({}).packedLunch).toBe(false);
    expect(person({ packedLunch: "on" }).packedLunch).toBe(true);
  });
});
