import type { HouseholdDraft, MemberDraft } from "./types";

/** A Monday. */
export const START = "2026-12-21";

export function member(over: Partial<MemberDraft> = {}): MemberDraft {
  return {
    id: "asha",
    name: "Asha",
    isAccountHolder: true,
    sex: "female",
    ageYears: 30,
    heightCm: 165,
    weightKg: 65,
    targetWeightKg: 60,
    goal: "lose",
    paceKgPerWeek: 0.25,
    activity: "light",
    diet: "vegetarian",
    allergiesDeclared: true,
    allergies: [],
    unmappedAllergies: [],
    conditionsDeclared: true,
    conditions: [],
    unmappedConditions: [],
    medicines: [],
    pregnant: false,
    breastfeeding: false,
    ...over,
  };
}

export function household(over: Partial<HouseholdDraft> = {}): HouseholdDraft {
  return {
    id: "h1",
    members: [member()],
    mealsWanted: ["breakfast", "lunch", "dinner", "snack"],
    cuisines: ["maharashtrian"],
    ...over,
  };
}
