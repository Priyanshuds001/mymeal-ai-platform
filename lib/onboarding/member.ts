import type { Goal } from "../domain/types";
import { parseIsoDate } from "./dates";
import type { MemberAnswers, OnboardingGoal, Pace } from "./types";

export const ADULT_AGE = 18;

/** Whole years on `today`, or null for a bad or future date of birth. */
export function ageFromBirthDate(birthDate: string, today: string): number | null {
  const b = parseIsoDate(birthDate);
  const t = parseIsoDate(today);
  if (!b || !t) return null;
  if (b.y < 1900) return null;
  if (b.y > t.y || (b.y === t.y && (b.m > t.m || (b.m === t.m && b.d > t.d)))) return null;
  const beforeBirthday = t.m < b.m || (t.m === b.m && t.d < b.d);
  return t.y - b.y - (beforeBirthday ? 1 : 0);
}

/** Age from the date of birth when there is one, else the age typed in. */
export function ageOf(m: Pick<MemberAnswers, "birthDate" | "ageYears">, today: string): number | null {
  if (m.birthDate !== undefined) return ageFromBirthDate(m.birthDate, today);
  return typeof m.ageYears === "number" && Number.isInteger(m.ageYears) && m.ageYears >= 0 && m.ageYears <= 130 ? m.ageYears : null;
}

const PACE_KG: Record<Pace, number> = { gentle: 0.25, steady: 0.5, faster: 0.75 };
export const paceToKg = (p: Pace): number => PACE_KG[p];

export function allowedGoals(ageYears: number): OnboardingGoal[] {
  return ageYears >= ADULT_AGE ? ["lose", "maintain", "gain"] : ["healthy_growth"];
}

/** The domain rules know three goals; healthy growth is planned as maintain. */
export const toDomainGoal = (g: OnboardingGoal): Goal => (g === "healthy_growth" ? "maintain" : g);
