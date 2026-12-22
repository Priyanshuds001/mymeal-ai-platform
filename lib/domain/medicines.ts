// Spec 019 AC-MED-04. The box is free text, so "none" typed there must not read as a medicine. Whole entry only: anything else,
// in any script, counts. `mymeal.listed_medicines` in the database is the same rule.
const NONE = new Set(["", "none", "nil", "no", "na"]);

export function listedMedicines(entries: string[] | null | undefined): string[] {
  return (entries ?? []).filter((e) => !NONE.has(e.toLowerCase().replace(/[\p{P}\p{S}\s]/gu, "")));
}
