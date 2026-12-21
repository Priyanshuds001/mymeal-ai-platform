import type { MemberAnswers } from "./types";

/** Edits to these apply to upcoming meals at once (FR-CUS-15, AC-ONB-26). */
const NOW = new Set<string>(["allergies", "typedAllergies", "conditions", "typedConditions", "medicines", "pregnant", "breastfeeding", "consentGiven"]);

/** Edits to these change the calorie and protein targets (AC-ONB-20). */
const TARGETS = new Set<string>([
  "sex", "birthDate", "ageYears", "heightCm", "weightKg", "targetWeightKg", "goal", "pace", "activity", "pregnant", "breastfeeding", "conditions",
]);

/** Fields that are not health data. Everything else on a person is treated as health data. */
const PROFILE = new Set<string>(["name", "relation", "packedLunch"]);

/** Not logged as field changes: identity, and values derived from other records. */
const UNTRACKED = new Set<string>(["id", "isAccountHolder", "consentGiven", "allergiesDeclared", "conditionsDeclared"]);

export type ChangeEffect = "now" | "next_plan";
export interface FieldChange {
  field: string;
  effect: ChangeEffect;
  kind: "health" | "profile";
}

export const changeEffect = (field: string): ChangeEffect => (NOW.has(field) ? "now" : "next_plan");
export const affectsTargets = (field: string): boolean => TARGETS.has(field);

/** Order-independent text for comparing a value, so an array rebuilt with the same content is not a change. */
function canon(v: unknown): string {
  if (Array.isArray(v)) return JSON.stringify(v.map(canon).sort());
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return JSON.stringify(Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => [k, canon(o[k])]));
  }
  if (typeof v === "number" && !Number.isFinite(v)) return JSON.stringify(String(v));
  return JSON.stringify(v ?? null);
}

/** Which fields differ. Names only: no old or new value ever leaves this function (AC-ONB-27). */
export function changedFields(before: Partial<MemberAnswers>, after: Partial<MemberAnswers>): FieldChange[] {
  const keys = new Set<string>([...Object.keys(before), ...Object.keys(after)]);
  const out: FieldChange[] = [];
  for (const field of keys) {
    if (UNTRACKED.has(field)) continue;
    const a = (before as Record<string, unknown>)[field];
    const b = (after as Record<string, unknown>)[field];
    if (canon(a) === canon(b)) continue;
    out.push({ field, effect: changeEffect(field), kind: PROFILE.has(field) ? "profile" : "health" });
  }
  return out;
}
