import { allergenName } from "./safety";
// Spec 019 AC-MED-04. The box is free text, so "none" typed there must not read as a medicine. Whole entry only: anything else,
// in any script, counts. `mymeal.listed_medicines` in the database is the same rule.
const NONE = new Set(["", "none", "nil", "no", "na"]);

export function listedMedicines(entries: string[] | null | undefined): string[] {
  return (entries ?? []).filter((e) => !NONE.has(e.toLowerCase().replace(/[\p{P}\p{S}\s]/gu, "")));
}

/** AC-MED-22: shown under the medicines box before anything is saved. */
export const MEDICINE_HINT = "Separate with commas. A dietitian will check your plan before you can confirm it.";

/** AC-MED-21. It says nothing about what a medicine does or which food it clashes with (SAF-07). */
export const MEDICINE_ADVICE = "Ask your doctor or pharmacist about food with your medicines. Our check does not replace their advice.";

/** The safety line of a plan that passed. No medicine list is signed, so it never says medicines were checked. */
export function customerSafetyWords(people: { medicines?: string[] | null; allergies: { allergen: string }[] }[]) {
  const taking = people.some((p) => listedMedicines(p.medicines).length > 0);
  const allergens = [...new Set(people.flatMap((p) => p.allergies.map((a) => allergenName(a.allergen))))];
  const checked = allergens.length
    ? `No ${allergens.join(" or ")} in any dish.`
    : taking ? "Every dish was checked against your diet and allergies." : "Every dish was checked against your health details.";
  return { checked, advice: taking ? MEDICINE_ADVICE : null };
}

/** AC-MED-23: until a signed list exists, every medicine is one the list does not know. */
export function reviewerMedicines(entries: string[] | null | undefined): string {
  return listedMedicines(entries).map((m) => `${m} (not in our list: check by hand)`).join(", ") || "None";
}
