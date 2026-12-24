import { ageOf } from "./member";
import type { HouseholdAnswers, MemberAnswers } from "./types";

/** What a form shows: every field name maps to the list of values it holds. The reverse of `form.ts`. */
export type Values = Record<string, string[]>;

export const first = (v: Values | undefined, k: string): string => v?.[k]?.[0] ?? "";
export const has = (v: Values | undefined, k: string, x: string): boolean => v?.[k]?.includes(x) ?? false;

/** Echo of a submitted form, text only, so a refused form keeps what the customer typed. */
export function formValues(f: FormData): Values {
  const out: Values = {};
  for (const [k, v] of f.entries()) if (typeof v === "string" && !k.startsWith("$")) (out[k] ??= []).push(v);
  return out;
}

const ALLERGEN_PICK: Record<string, string> = { peanut: "Peanuts", milk: "Dairy", gluten: "Gluten", soy: "Soy", tree_nut: "Tree nuts", sesame: "Sesame", shellfish: "Shellfish" };
const CONDITION_PICK: Record<string, string> = { diabetes: "Diabetes", thyroid: "Thyroid", kidney: "Kidney condition", hypertension: "High blood pressure" };
const num = (n: number | undefined): string[] => (n === undefined || Number.isNaN(n) ? [] : [String(n)]);
const one = (s: string | undefined): string[] => (s ? [s] : []);

export function aboutValues(m: MemberAnswers, today: string): Values {
  const age = ageOf(m, today);
  return { sex: one(m.sex), ageYears: num(age ?? undefined), heightCm: num(m.heightCm), weightKg: num(m.weightKg), targetWeightKg: num(m.targetWeightKg), goal: one(m.goal), pace: one(m.pace) };
}

export function dayValues(h: HouseholdAnswers, m: MemberAnswers): Values {
  const rules = m.fasting ?? [];
  const weekly = rules.filter((r) => r.kind === "weekday");
  const festivals = rules.filter((r) => r.kind === "festival");
  const dates = rules.filter((r) => r.kind === "date");
  const mode = weekly.length ? "weekly" : festivals.length ? "festival" : dates.length ? "date" : "none";
  return {
    activity: one(m.activity),
    workType: one(m.workType),
    exerciseTime: one(m.exerciseTime),
    mealsWanted: [...h.mealsWanted],
    visitWindows: [...h.visitWindows],
    fastMode: [mode],
    fastWeekdays: weekly.map((r) => String(r.kind === "weekday" ? r.weekday : "")),
    fastDates: dates.map((r) => (r.kind === "date" ? r.onDate : "")),
    fastType: one(rules[0]?.type),
    fastUntil: [rules[0]?.atNight ? "night" : "all_day"],
    rockSalt: rules[0]?.rockSalt ? ["on"] : [],
    festivals: festivals.length ? [festivals.map((r) => (r.kind === "festival" ? r.festival : "")).join(", ")] : [],
  };
}

export function foodValues(m: MemberAnswers, consented: boolean): Values {
  const picks = (m.allergies ?? []).filter((a) => Object.hasOwn(ALLERGEN_PICK, a.allergen));
  const otherTags = (m.allergies ?? []).filter((a) => !Object.hasOwn(ALLERGEN_PICK, a.allergen)).map((a) => a.allergen);
  const condPicks = (m.conditions ?? []).filter((c) => Object.hasOwn(CONDITION_PICK, c)).map((c) => CONDITION_PICK[c]);
  const otherConds = (m.conditions ?? []).filter((c) => !Object.hasOwn(CONDITION_PICK, c));
  const anyAllergy = (m.allergies?.length ?? 0) + (m.typedAllergies?.length ?? 0) > 0;
  const anyCondition = (m.conditions?.length ?? 0) + (m.typedConditions?.length ?? 0) > 0 || m.pregnant === true || m.breastfeeding === true;
  const flags = [...(m.pregnant ? ["Pregnancy"] : []), ...(m.breastfeeding ? ["Breastfeeding"] : [])];
  const typedAllergy = [...(m.typedAllergies ?? []), ...otherTags].join(", ");
  const typedCondition = [...(m.typedConditions ?? []), ...otherConds].join(", ");
  return {
    diet: one(m.diet),
    allergyPicks: picks.map((a) => ALLERGEN_PICK[a.allergen]),
    allergyTyped: typedAllergy ? [typedAllergy] : [],
    allergyNone: m.allergiesDeclared === true && !anyAllergy ? ["on"] : [],
    conditionPicks: [...condPicks, ...flags, ...(m.conditionsDeclared === true && !anyCondition ? ["None"] : [])],
    conditionTyped: typedCondition ? [typedCondition] : [],
    medicines: (m.medicines ?? []).length ? [(m.medicines ?? []).join(", ")] : [],
    consent: consented ? ["on"] : [],
  };
}

export function tastesValues(h: HouseholdAnswers): Values {
  return {
    cuisines: [...h.cuisines],
    dislikes: [(h.dislikes ?? []).join(", ")],
    spice: one(h.spice),
    oil: h.oil === "regular" ? ["normal"] : one(h.oil),
    weeklyBudgetInr: h.weeklyBudgetInr == null ? [""] : [String(h.weeklyBudgetInr)],
    equipment: [...(h.equipment ?? [])],
  };
}

/** The add-or-edit-a-person form shows the about, day-fasting and food answers together. */
export function personValues(m: MemberAnswers, h: HouseholdAnswers, consented: boolean, today: string): Values {
  const day = dayValues(h, m);
  return {
    name: [m.name],
    relation: one(m.relation),
    ...aboutValues(m, today),
    // one or the other: a worked-out age next to the date would look like a second answer (AC-ONB-38)
    ...(m.birthDate ? { birthDate: [m.birthDate], ageYears: [] } : {}),
    activity: day.activity,
    fastMode: day.fastMode, fastWeekdays: day.fastWeekdays, fastDates: day.fastDates, fastType: day.fastType, fastUntil: day.fastUntil, rockSalt: day.rockSalt, festivals: day.festivals,
    ...foodValues(m, consented),
    packedLunch: m.packedLunch ? ["on"] : [],
    cuisines: [...(m.cuisines ?? [])],
    dislikes: [(m.dislikes ?? []).join(", ")],
    spice: one(m.spice),
    mealsAtHome: [...(m.mealsAtHome ?? [])],
  };
}
