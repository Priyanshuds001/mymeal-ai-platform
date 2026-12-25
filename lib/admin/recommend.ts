import { shareOf } from "../domain/slot-share";
import { calculateTargets } from "../domain/targets";
import type { Activity, Goal, Sex } from "../domain/types";

/** What the plan review screen suggests. Worked out from the app's own target rules, not by a language model. */
export interface ReviewPerson {
  name: string;
  ageYears: number | null;
  body?: { sex: Sex | null; heightCm: number | null; weightKg: number | null; activity: Activity | null; goal: Goal | null; pace: number | null };
  conditions: string[];
  medicines: string[];
  pregnant: boolean;
  breastfeeding: boolean;
}
export interface ReviewMeal { date: string; meal?: string; eaters: { name: string; kcal: number; protein?: number }[] }
export interface Recommendation {
  verdict: "good" | "changes" | "check";
  changes: string[];
  byHand: string[];
}

export function recommend(people: ReviewPerson[], meals: ReviewMeal[], blocked: (string | null)[]): Recommendation {
  const changes = [...new Set(blocked)].map((i) => `Replace ${i ?? "the blocked dish"}: a safety rule blocked it.`);
  const byHand: string[] = [];
  for (const p of people) {
    const medical = [...p.conditions, ...p.medicines, ...(p.pregnant ? ["pregnancy"] : []), ...(p.breastfeeding ? ["breastfeeding"] : [])];
    if (medical.length) byHand.push(`${p.name}: check the dishes suit ${medical.join(", ")}.`);
    if (p.ageYears !== null && p.ageYears < 18) byHand.push(`${p.name} is under 18: check portions by hand.`);

    const mine = meals.flatMap((m) => m.eaters.filter((e) => e.name === p.name).map((e) => ({ ...e, date: m.date, meal: m.meal })));
    const b = p.body;
    if (!mine.length || !b?.sex || !b.heightCm || !b.weightKg || !b.activity || !b.goal || p.ageYears === null) {
      byHand.push(`${p.name}: not enough details to compare with a daily target.`);
      continue;
    }
    const t = calculateTargets({
      id: p.name, name: p.name, sex: b.sex, ageYears: p.ageYears, heightCm: b.heightCm, weightKg: b.weightKg, targetWeightKg: b.weightKg,
      goal: b.goal, paceKgPerWeek: b.pace ?? 0, activity: b.activity, diet: "vegetarian", allergies: [], unmappedAllergies: [],
      conditions: p.conditions, unmappedConditions: [], medicines: p.medicines, pregnant: p.pregnant, breastfeeding: p.breastfeeding,
    });
    const dates = [...new Set(mine.map((e) => e.date))], days = dates.length;
    // the target for the meals in this plan, averaged over its days: meals the home did not ask for are not missing food
    const share = dates.reduce((a, d) => { const m = mine.filter((e) => e.date === d); return a + (m.every((e) => e.meal) ? shareOf(m.map((e) => e.meal!)) : 1); }, 0) / days;
    const part = share < 0.999 ? " for these meals" : "";
    const kcal = Math.round(mine.reduce((a, e) => a + e.kcal, 0) / days);
    const protein = Math.round(mine.reduce((a, e) => a + (e.protein ?? 0), 0) / days);
    const wantKcal = Math.round(t.kcal * share);
    const wantProtein = Math.round(t.proteinG * share);
    if (Math.abs(kcal - wantKcal) > wantKcal * 0.1) {
      changes.push(`${p.name}: ${kcal > wantKcal ? "lower" : "raise"} calories by about ${Math.abs(kcal - wantKcal)} a day (plan ${kcal}, target ${wantKcal}${part}).`);
    }
    // with a kidney condition, more protein is never suggested by the software
    if (protein < wantProtein * 0.9 && !p.conditions.includes("kidney")) {
      changes.push(`${p.name}: add about ${wantProtein - protein} g of protein a day (plan ${protein} g, target ${wantProtein} g${part}), with foods that suit their diet and allergies.`);
    }
  }
  return { verdict: changes.length ? "changes" : byHand.length ? "check" : "good", changes, byHand };
}
