import type { Activity, Person } from "./types";

export const CONFIG = {
  minKcal: { female: 1200, male: 1500 },
  maxPaceWithoutDietitian: 0.5,
  adultAge: 18,
  kcalPerKg: 7700,
} as const;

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

export function isMedicallyFlagged(p: Person): boolean {
  return (
    p.conditions.length > 0 ||
    p.unmappedConditions.length > 0 ||
    p.pregnant ||
    p.breastfeeding ||
    p.ageYears < CONFIG.adultAge ||
    (p.goal === "lose" && p.paceKgPerWeek > CONFIG.maxPaceWithoutDietitian)
  );
}

export function calculateTargets(p: Person): Targets {
  const bmr = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.ageYears + (p.sex === "male" ? 5 : -161);
  const tdee = bmr * ACTIVITY[p.activity];
  const daily = (p.paceKgPerWeek * CONFIG.kcalPerKg) / 7;
  let kcal = p.goal === "lose" ? tdee - daily : p.goal === "gain" ? tdee + daily : tdee;
  const floor = CONFIG.minKcal[p.sex];
  const flooredAtMinimum = kcal < floor;
  if (flooredAtMinimum) kcal = floor;

  const proteinG = (p.activity === "sedentary" ? 1.2 : 1.6) * p.weightKg;
  const fatG = (kcal * 0.25) / 9;
  const carbsG = (kcal - proteinG * 4 - fatG * 9) / 4;
  return { kcal, proteinG, carbsG, fatG, medicalFlag: isMedicallyFlagged(p), flooredAtMinimum };
}
