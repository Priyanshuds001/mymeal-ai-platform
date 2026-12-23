import { listedMedicines } from "./medicines";
import type { Activity, Person } from "./types";

export const CONFIG = {
  minKcal: { female: 1200, male: 1500 },
  maxPaceWithoutDietitian: 0.5,
  adultAge: 18,
  kcalPerKg: 7700,
  underweightBmi: 18.5,
} as const;

/** The limits an admin may tighten (spec 018 AC-ADX-16). `maxPace` caps the pace used; above `reviewAbove` a person asking to lose is checked. */
export interface PlanLimits {
  minKcalFemale: number;
  minKcalMale: number;
  maxPace: number;
  reviewAbove: number;
}

const BUILT_IN: PlanLimits = { minKcalFemale: CONFIG.minKcal.female, minKcalMale: CONFIG.minKcal.male, maxPace: 0.75, reviewAbove: CONFIG.maxPaceWithoutDietitian };
// one setting for the whole platform, so it is held here and not passed through every screen
let active: PlanLimits = BUILT_IN;

/** Takes what was saved, but only where it is stricter than built in. Anything unreadable means the built-in value. */
export function setPlanLimits(saved: Partial<PlanLimits> | null | undefined): void {
  const stricter = (key: keyof PlanLimits, pick: (a: number, b: number) => number) => {
    const v = saved?.[key];
    return typeof v === "number" && Number.isFinite(v) && v >= 0 ? pick(v, BUILT_IN[key]) : BUILT_IN[key];
  };
  active = {
    minKcalFemale: stricter("minKcalFemale", Math.max),
    minKcalMale: stricter("minKcalMale", Math.max),
    maxPace: stricter("maxPace", Math.min),
    reviewAbove: stricter("reviewAbove", Math.min),
  };
}

export const planLimits = (): PlanLimits => active;

const ACTIVITY: Record<Activity, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export interface Targets {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  medicalFlag: boolean;
  flooredAtMinimum: boolean;
}

/** Losing weight is not planned for someone already underweight (WHO BMI below 18.5). */
const underweightAndLosing = (p: Person): boolean => p.goal === "lose" && p.weightKg / (p.heightCm / 100) ** 2 < CONFIG.underweightBmi;

export function isMedicallyFlagged(p: Person): boolean {
  return (
    p.conditions.length > 0 ||
    p.unmappedConditions.length > 0 ||
    listedMedicines(p.medicines).length > 0 ||
    p.pregnant ||
    p.breastfeeding ||
    p.ageYears < CONFIG.adultAge ||
    underweightAndLosing(p) ||
    (p.goal === "lose" && p.paceKgPerWeek > active.reviewAbove)
  );
}

export function calculateTargets(p: Person): Targets {
  const bmr = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.ageYears + (p.sex === "male" ? 5 : p.sex === "female" ? -161 : (5 - 161) / 2);
  const tdee = bmr * ACTIVITY[p.activity];
  const daily = (Math.min(p.paceKgPerWeek, active.maxPace) * CONFIG.kcalPerKg) / 7;
  // a cut for someone still growing is for a dietitian to set, never automatic
  // nor in pregnancy or breastfeeding, whatever goal was picked
  const mayCut = p.ageYears >= CONFIG.adultAge && !underweightAndLosing(p) && !p.pregnant && !p.breastfeeding;
  let kcal = p.goal === "lose" && mayCut ? tdee - daily : p.goal === "gain" ? tdee + daily : tdee;
  // when the sex is not known the higher minimum applies: eating too little is the risk to avoid
  const floor = p.sex === "female" ? active.minKcalFemale : active.minKcalMale;
  const flooredAtMinimum = kcal < floor;
  if (flooredAtMinimum) kcal = floor;

  // a kidney condition gets no raised protein target: 0.8 g/kg until a dietitian sets one
  const perKg = p.conditions.includes("kidney") ? 0.8 : p.activity === "sedentary" ? 1.2 : 1.6;
  const proteinG = perKg * p.weightKg;
  const fatG = (kcal * 0.25) / 9;
  const carbsG = (kcal - proteinG * 4 - fatG * 9) / 4;
  return { kcal, proteinG, carbsG, fatG, medicalFlag: isMedicallyFlagged(p), flooredAtMinimum };
}
