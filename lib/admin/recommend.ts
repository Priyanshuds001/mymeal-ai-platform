import { sampleIngredients } from "../domain/sample-ingredients";
import { poorChoice, proteinFamilies } from "../domain/suits";
import { shareOf } from "../domain/slot-share";
import { calculateTargets } from "../domain/targets";
import type { Activity, Goal, Sex } from "../domain/types";
import { conditionsInText, KNOWN_CONDITIONS, withWritten } from "../onboarding/conditions";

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
export interface ReviewMeal { date: string; meal?: string; dish?: string | null; lines?: { name: string; grams: number }[]; eaters: { name: string; kcal: number; protein?: number }[] }
export interface Recommendation {
  verdict: "good" | "changes" | "check";
  changes: string[];
  byHand: string[];
}

const idByName = new Map(Object.values(sampleIngredients).map((i) => [i.name.toLowerCase(), i.id]));
const linesOf = (m: ReviewMeal) => (m.lines ?? []).flatMap((l) => { const id = idByName.get(l.name.toLowerCase()); return id ? [{ ingredientId: id, grams: l.grams }] : []; });
const SHOWN = 6;
/** The page gives picked conditions and the customer's own words in one list. */
const known = (conditions: string[]) => withWritten(conditions.filter((c) => KNOWN_CONDITIONS.has(c)), conditions);

/** AC-PLN-50: the dishes to look at first for this person, and days with soya at more than one meal. */
function lookFirst(p: ReviewPerson, meals: ReviewMeal[]): string[] {
  const mine = meals.filter((m) => m.dish && m.eaters.some((e) => e.name === p.name));
  const eater = { conditions: known(p.conditions), pregnant: p.pregnant, ageYears: p.ageYears ?? 99 };
  const dishes = [...new Set(mine.flatMap((m) => {
    const why = poorChoice(eater, linesOf(m), sampleIngredients);
    return why.length ? [`${m.dish} (${why.map((w) => (w === "protein" ? "high in protein" : sampleIngredients[w].name.toLowerCase())).join(", ")})`] : [];
  }))];
  const soya = new Map<string, number>();
  for (const m of mine) if (proteinFamilies(linesOf(m).map((l) => l.ingredientId)).includes("soya")) soya.set(m.date, (soya.get(m.date) ?? 0) + 1);
  const days = [...soya.values()].filter((n) => n > 1).length;
  return [
    ...(dishes.length ? [`${p.name}: look first at ${dishes.slice(0, SHOWN).join(", ")}${dishes.length > SHOWN ? ` and ${dishes.length - SHOWN} more` : ""}.`] : []),
    ...(days ? [`${p.name}: soya is in more than one meal on ${days === 1 ? "1 day" : `${days} days`}.`] : []),
  ];
}

export function recommend(people: ReviewPerson[], meals: ReviewMeal[], blocked: (string | null)[]): Recommendation {
  const changes = [...new Set(blocked)].map((i) => `Replace ${i ?? "the blocked dish"}: a safety rule blocked it.`);
  const byHand: string[] = [];
  for (const p of people) {
    const medical = [...p.conditions, ...p.medicines, ...(p.pregnant ? ["pregnancy"] : []), ...(p.breastfeeding ? ["breastfeeding"] : [])];
    if (medical.length) byHand.push(`${p.name}: check the dishes suit ${medical.join(", ")}.`);
    byHand.push(...lookFirst(p, meals));
    // ICMR-NIN 2020: about 350 kcal more a day from the fourth month, and 520 to 600 when breastfeeding. The target does not add it.
    if (p.pregnant || p.breastfeeding) byHand.push(`${p.name}: the calorie target does not include the extra food needed ${p.pregnant ? "in pregnancy" : "when breastfeeding"}. Decide how much to add.`);
    if (p.ageYears !== null && p.ageYears < 18) byHand.push(`${p.name} is under 18: check portions by hand.`);

    const mine = meals.flatMap((m) => m.eaters.filter((e) => e.name === p.name).map((e) => ({ ...e, date: m.date, meal: m.meal })));
    const b = p.body;
    if (!mine.length || !b?.sex || !b.heightCm || !b.weightKg || !b.activity || !b.goal || p.ageYears === null || ((b.goal === "lose" || b.goal === "gain") && b.pace === null)) {
      byHand.push(`${p.name}: not enough details to compare with a daily target.`);
      continue;
    }
    const t = calculateTargets({
      id: p.name, name: p.name, sex: b.sex, ageYears: p.ageYears, heightCm: b.heightCm, weightKg: b.weightKg, targetWeightKg: b.weightKg,
      goal: b.goal, paceKgPerWeek: b.pace ?? 0, activity: b.activity, diet: "vegetarian", allergies: [], unmappedAllergies: [],
      conditions: known(p.conditions), unmappedConditions: [], medicines: p.medicines, pregnant: p.pregnant, breastfeeding: p.breastfeeding,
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
    // with a kidney condition, or one we cannot name, more protein is never suggested by the software
    const unnamed = p.conditions.some((c) => !KNOWN_CONDITIONS.has(c) && !conditionsInText([c]).length);
    if (protein < wantProtein * 0.9 && !unnamed && !known(p.conditions).includes("kidney")) {
      changes.push(`${p.name}: add about ${wantProtein - protein} g of protein a day (plan ${protein} g, target ${wantProtein} g${part}), with foods that suit their diet and allergies.`);
    }
  }
  return { verdict: changes.length ? "changes" : byHand.length ? "check" : "good", changes, byHand };
}
