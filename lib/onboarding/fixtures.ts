import type { HouseholdAnswers, MemberAnswers } from "./types";

/** A complete adult account holder. Tests change one field at a time. */
export function holder(over: Partial<MemberAnswers> = {}): MemberAnswers {
  return {
    id: "asha",
    name: "Asha",
    isAccountHolder: true,
    relation: "self",
    sex: "female",
    birthDate: "1992-03-10",
    heightCm: 165,
    weightKg: 68,
    targetWeightKg: 62,
    goal: "lose",
    pace: "steady",
    activity: "moderate",
    diet: "vegetarian",
    allergiesDeclared: true,
    allergies: [{ allergen: "peanut", severity: "severe" }],
    conditionsDeclared: true,
    conditions: [],
    consentGiven: true,
    ...over,
  };
}

/** A complete child member. */
export function child(over: Partial<MemberAnswers> = {}): MemberAnswers {
  return {
    id: "aarav",
    name: "Aarav",
    isAccountHolder: false,
    relation: "child",
    sex: "male",
    birthDate: "2018-06-01",
    heightCm: 128,
    weightKg: 26,
    goal: "healthy_growth",
    activity: "light",
    diet: "vegetarian",
    allergiesDeclared: true,
    allergies: [],
    conditionsDeclared: true,
    conditions: [],
    consentGiven: true,
    ...over,
  };
}

export function household(members: MemberAnswers[], over: Partial<HouseholdAnswers> = {}): HouseholdAnswers {
  return {
    id: "h1",
    mealsWanted: ["breakfast", "lunch", "dinner"],
    visitWindows: ["morning"],
    cuisines: ["north_indian"],
    members,
    ...over,
  };
}

export const TODAY = "2026-12-20";
