import { CONFIG } from "../domain/targets";
import type { Defaults, FastingType, HouseholdDraft, InputCheck, MemberDraft, Person } from "./types";

/** Turns a complete draft into a domain Person. Call only after `checkInputs` passed this member. */
export function toPerson(m: MemberDraft, fastingToday?: FastingType): Person {
  return {
    id: m.id,
    name: m.name,
    sex: m.sex!,
    ageYears: m.ageYears!,
    heightCm: m.heightCm!,
    weightKg: m.weightKg!,
    targetWeightKg: m.targetWeightKg ?? m.weightKg!,
    goal: m.goal!,
    paceKgPerWeek: m.paceKgPerWeek ?? 0,
    activity: m.activity!,
    diet: m.diet!,
    allergies: m.allergies ?? [],
    unmappedAllergies: m.unmappedAllergies ?? [],
    conditions: m.conditions ?? [],
    unmappedConditions: m.unmappedConditions ?? [],
    medicines: m.medicines ?? [],
    pregnant: m.pregnant ?? false,
    breastfeeding: m.breastfeeding ?? false,
    ...(fastingToday ? { fastingToday } : {}),
  };
}

/** SRS 3.3 / FR-AI-13: optional inputs and their defaults. */
export const DEFAULTS: Defaults = {
  spice: "medium",
  oil: "low",
  weeklyBudgetInr: null,
  equipment: ["gas_stove", "pressure_cooker"],
};

export function applyDefaults(h: HouseholdDraft): Defaults {
  return {
    spice: h.spice ?? DEFAULTS.spice,
    oil: h.oil ?? DEFAULTS.oil,
    weeklyBudgetInr: h.weeklyBudgetInr === undefined ? DEFAULTS.weeklyBudgetInr : h.weeklyBudgetInr,
    equipment: h.equipment ?? [...DEFAULTS.equipment],
  };
}

const present = (v: unknown) => v !== undefined && v !== null;

/** Required fields for one person, in a fixed order. Pace is not required for "maintain". */
function missingForMember(m: MemberDraft): string[] {
  const gaps: string[] = [];
  const need = (key: keyof MemberDraft, ok: boolean) => {
    if (!ok) gaps.push(`${m.id}.${String(key)}`);
  };
  need("sex", present(m.sex));
  need("ageYears", present(m.ageYears));
  need("heightCm", present(m.heightCm));
  need("weightKg", present(m.weightKg));
  need("goal", present(m.goal));
  need("paceKgPerWeek", m.goal === "maintain" || present(m.paceKgPerWeek));
  need("activity", present(m.activity));
  need("diet", present(m.diet));
  need("allergiesDeclared", m.allergiesDeclared === true);
  need("conditionsDeclared", m.conditionsDeclared === true);
  return gaps;
}

/**
 * FR-AI-13: no plan is generated while a required input is missing.
 * Gaps in the household or the account holder block everything (`missing`).
 * Gaps in any other member only leave that member out (`skipped`), FR-CUS-18.
 * A child under 2 is left out whatever else is known (AC-AI-30): these are family dishes, not food for a baby.
 */
export function checkInputs(h: HouseholdDraft): InputCheck {
  const missing: string[] = [];
  if (h.mealsWanted.length === 0) missing.push("household.mealsWanted");
  if (h.cuisines.length === 0) missing.push("household.cuisines");
  if (!h.members.some((m) => m.isAccountHolder)) missing.push("household.accountHolder");

  const skipped: InputCheck["skipped"] = [];
  const planned: MemberDraft[] = [];
  for (const m of h.members) {
    const tooYoung = present(m.ageYears) && m.ageYears! < CONFIG.minPlanAge;
    const gaps = tooYoung ? [`${m.id}.under2`] : missingForMember(m);
    if (gaps.length === 0) planned.push(m);
    else if (m.isAccountHolder) missing.push(...gaps);
    else skipped.push({ memberId: m.id, name: m.name, missing: gaps });
  }
  return { missing, skipped, planned };
}
