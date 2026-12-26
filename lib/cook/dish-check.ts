/**
 * Spec 016 AC-CKR-11 and 008 AC-COOK-29: is a library dish safe for each person it was made for, and which dishes can be suggested.
 * The rules are 001's safety core; this adds only the words a cook may see. A reason never names a medical condition. Server only:
 * the input holds health details.
 */
import { DISHES, servedTo } from "../ai/rule-based/dishes";
import type { MealSlot } from "../ai/types";
import { sampleIngredients } from "../domain/sample-ingredients";
import { validateMeal } from "../domain/safety";
import type { Diet, FastingType, Person } from "../domain/types";
import { dietWordIn, namesAllergen } from "./dish-words";

/** `needsReview`: something the rules cannot clear (a child, a medical condition, pregnancy, breastfeeding, consent withdrawn). */
export type Eater = { id: string; name: string; diet: Diet | null; allergies: string[]; unmappedAllergies: string[]; fastingToday?: FastingType; needsReview?: boolean };
export type DishResult = { profileId: string; ok: boolean | null; reason: string | null };

const find = (name: string) => DISHES.find((d) => d.name.toLowerCase() === name.trim().toLowerCase());
const spoken = (allergen: string) => allergen.replace(/_/g, " ");

function reasonFor(name: string, dish: (typeof DISHES)[number], e: Eater) {
  const diet: Diet = e.diet ?? "non_vegetarian"; // unknown diet: allergies and fasting still count, and the dish is never cleared
  const person = { id: e.id, diet, allergies: e.allergies.map((allergen) => ({ allergen, severity: "severe" })), unmappedAllergies: e.unmappedAllergies, fastingToday: e.fastingToday } as Person;
  const { violations } = validateMeal({ lines: dish.lines, eaters: [person], ingredients: sampleIngredients });
  const has = violations.find((v) => v.rule === "SAF-01");
  if (has) return `contains ${spoken(has.detail.replace("Contains ", ""))}, which ${name} avoids`;
  if (violations.some((v) => v.rule === "SAF-12" || v.rule === "SAF-02")) return `cannot be checked for ${name}'s allergy`;
  if (violations.some((v) => v.rule === "DIET")) return `does not fit ${name}'s ${diet.replace("_", "-")} food`;
  if (violations.some((v) => v.rule === "FAST")) return `is not allowed on ${name}'s fast today`;
  if (violations.some((v) => v.rule === "AMOUNT")) return "has too much of one ingredient";
  return null;
}

/** A typed dish has no ingredient list, so only its words can be judged (AC-COOK-28). It can be refused, never cleared. */
function typedReason(dish: string, e: Eater) {
  const has = e.allergies.find((a) => namesAllergen(dish, a));
  if (has) return `contains ${spoken(has)}, which ${e.name} avoids`;
  if (e.unmappedAllergies.length) return `cannot be checked for ${e.name}'s allergy`;
  if (e.diet && dietWordIn(dish, e.diet)) return `does not fit ${e.name}'s ${e.diet.replace("_", "-")} food`;
  return null;
}

const unclear = (e: Eater) => !e.diet || !!e.needsReview;

/** null: a typed dish with nothing against it, so it stays "not checked". A result with `ok: null` could not be cleared either way. */
export function checkDish(name: string, eaters: Eater[], planned = false): DishResult[] | null {
  const dish = find(name);
  if (!dish && planned) return null;
  if (!dish) {
    const typed = eaters.map((e) => ({ profileId: e.id, reason: typedReason(name, e) }));
    return typed.some((r) => r.reason) ? typed.map((r) => ({ ...r, ok: r.reason ? false : null })) : null;
  }
  // one answer for the whole home: clearing everyone but one person would tell the cook who has a health reason (AC-SF2-05)
  const anyUnclear = eaters.some(unclear);
  return eaters.map((e) => {
    const reason = reasonFor(e.name, dish, e);
    return { profileId: e.id, ok: reason ? false : anyUnclear ? null : true, reason };
  });
}

/** Up to three dishes of this meal that are safe for everyone eating it. `turn` moves along the list for "new ideas". */
export function suggestDishes(slot: MealSlot, eaters: Eater[], opts: { skip?: string; turn: number }) {
  if (!eaters.length || eaters.some(unclear)) return [];
  const safe = DISHES.filter((d) => d.slot === slot && servedTo(d, eaters) && d.name.toLowerCase() !== opts.skip?.toLowerCase() && eaters.every((e) => reasonFor(e.name, d, e) === null));
  if (safe.length <= 3) return safe.map((d) => d.name);
  return [0, 1, 2].map((i) => safe[(opts.turn * 3 + i) % safe.length].name);
}
