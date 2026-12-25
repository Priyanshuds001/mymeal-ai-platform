import { shareOf } from "../domain/slot-share";
import type { MealSlot } from "../ai/types";
import type { Targets } from "../domain/targets";
import type { PlanMeal, ReviewPlan } from "./types";

const SLOTS: MealSlot[] = ["breakfast", "lunch", "snack", "dinner"];
const order = (a: { day: number; slot: MealSlot }, b: { day: number; slot: MealSlot }) => a.day - b.day || SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot);

export interface TabEntry {
  day: number;
  slot: MealSlot;
  name: string;
  portion: number;
  kcal: number;
  proteinG: number;
  skipped: boolean;
}

/** AC-PLN-02: one person's plan, with their own portion only. */
export function personTab(plan: ReviewPlan, personId: string): TabEntry[] {
  return plan.meals
    .filter((m) => m.personIds.includes(personId))
    .sort(order)
    .map((m) => ({
      day: m.day,
      slot: m.slot,
      name: m.name,
      portion: m.portions[personId],
      kcal: m.nutritionPerPerson[personId].kcal,
      proteinG: m.nutritionPerPerson[personId].proteinG,
      skipped: !!m.skip,
    }));
}

export interface TogetherMeal {
  slot: MealSlot;
  name: string;
  eaters: { personId: string; portion: number }[];
  /** Someone eating this dish is fasting that day (AC-PLN-06). */
  fasting: boolean;
  skipped: boolean;
}

/** AC-PLN-02: every dish once, with each eater's portion. A dish for one person is that person's own item. */
export function together(plan: ReviewPlan): { day: number; meals: TogetherMeal[] }[] {
  const days = new Map<number, PlanMeal[]>();
  for (const m of plan.meals) days.set(m.day, [...(days.get(m.day) ?? []), m]);
  return [...days.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([day, meals]) => ({
      day,
      meals: meals.sort(order).map((m) => ({
        slot: m.slot,
        name: m.name,
        eaters: m.personIds.map((id) => ({ personId: id, portion: m.portions[id] })),
        fasting: m.personIds.some((id) => plan.fasting.some((f) => f.memberId === id && f.day === day)),
        skipped: !!m.skip,
      })),
    }));
}

export interface DayTotals {
  plannedKcal: number;
  plannedProteinG: number;
  plannedCarbsG: number;
  plannedFatG: number;
  targetKcal: number;
  /** AC-PLN-03: within 5% of the calorie target, and not short of protein. */
  targetMet: boolean;
  /** AC-PLN-03: the protein is under 90% of the target for the meals this person has that day, and the screen says so. */
  proteinShort: boolean;
  /** These are planned figures; eaten figures come from spec 009. */
  label: "planned";
}

export const TARGET_BAND = 0.05;
export const PROTEIN_FLOOR = 0.9;

export function dayTotals(plan: ReviewPlan, personId: string, day: number, targets: Targets): DayTotals {
  const meals = plan.meals.filter((m) => m.day === day && !m.skip && m.personIds.includes(personId));
  const sum = (f: (n: PlanMeal["nutritionPerPerson"][string]) => number) => meals.reduce((s, m) => s + f(m.nutritionPerPerson[personId]), 0);
  const plannedKcal = sum((n) => n.kcal);
  const plannedProteinG = sum((n) => n.proteinG);
  // a skipped meal still counts towards the share, so skipping is not read as "enough"
  const share = shareOf(plan.meals.filter((m) => m.day === day && m.personIds.includes(personId)).map((m) => m.slot));
  const proteinShort = meals.length > 0 && plannedProteinG < targets.proteinG * share * PROTEIN_FLOOR;
  return {
    proteinShort,
    plannedKcal,
    plannedProteinG: sum((n) => n.proteinG),
    plannedCarbsG: sum((n) => n.carbsG),
    plannedFatG: sum((n) => n.fatG),
    targetKcal: targets.kcal,
    targetMet: meals.length > 0 && !proteinShort && Math.abs(plannedKcal - targets.kcal) / targets.kcal <= TARGET_BAND,
    label: "planned",
  };
}
