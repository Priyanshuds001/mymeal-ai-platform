// AC-AI-31 to 33. Which safe dishes are a poor choice for a person, by common dietary guidance. A preference, never a safety rule: it
// only decides which safe dish comes first and which ones the dietitian looks at first. PROVISIONAL: chosen by the developer from general
// guidance (WHO, ICMR-NIN 2024), so a dietitian has to confirm it, and the plan of anyone with a condition still waits for one.
import type { Ingredient, Person, RecipeLine } from "./types";

type Eater = Pick<Person, "conditions" | "pregnant" | "ageYears">;

const SWEET = ["jaggery", "sugar", "sabudana", "banana", "potato", "sweet_potato"];
const SATURATED = ["ghee", "coconut", "mutton", "paneer"];
/** Whole nuts are a choking risk for a small child. */
const NUTS = ["peanut", "almond", "cashew"];
const LEAVE_OUT: Record<string, string[]> = { diabetes: SWEET, pcos: SWEET, cholesterol: SATURATED, heart: SATURATED };
const SMALL_CHILD = 5;
/** With a kidney condition a dish should not carry more of its energy as protein than this. */
const KIDNEY_PROTEIN_SHARE = 0.15;

const energy = (lines: RecipeLine[], db: Record<string, Ingredient>, key: "kcalPer100g" | "proteinPer100g") =>
  lines.reduce((sum, l) => sum + ((db[l.ingredientId]?.[key] ?? 0) * l.grams) / 100, 0);

/** Why this dish is not a first choice for this person: ingredient ids, or "protein". Empty when nothing speaks against it. */
export function poorChoice(p: Eater, lines: RecipeLine[], db: Record<string, Ingredient>): string[] {
  const avoid = new Set([...p.conditions.flatMap((c) => LEAVE_OUT[c] ?? []), ...(p.pregnant ? ["papaya"] : []), ...(p.ageYears < SMALL_CHILD ? NUTS : [])]);
  const found = lines.map((l) => l.ingredientId).filter((id) => avoid.has(id));
  const kcal = energy(lines, db, "kcalPer100g");
  if (p.conditions.includes("kidney") && kcal > 0 && (energy(lines, db, "proteinPer100g") * 4) / kcal > KIDNEY_PROTEIN_SHARE) found.push("protein");
  return [...new Set(found)];
}

/** Rich protein foods that are served once a day at most, so a day is not four soya dishes. */
const FAMILY: Record<string, string> = { soy_chunks: "soya", tofu: "soya", paneer: "paneer", egg: "egg", chicken: "meat", mutton: "meat", fish_rohu: "meat" };
export const proteinFamilies = (ingredientIds: string[]): string[] => [...new Set(ingredientIds.flatMap((id) => FAMILY[id] ?? []))];
