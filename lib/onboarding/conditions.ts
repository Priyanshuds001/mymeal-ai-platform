import type { Sex } from "../domain/types";

/** The picks on the food-and-health screen, in screen order. */
export const CONDITION_PICKS = ["Diabetes", "Thyroid", "Kidney condition", "Pregnancy", "High blood pressure"] as const;

const CONDITIONS: Record<string, string> = {
  diabetes: "diabetes",
  thyroid: "thyroid",
  kidney: "kidney", "kidney condition": "kidney", "kidney disease": "kidney",
  "high blood pressure": "hypertension", hypertension: "hypertension", bp: "hypertension",
  "high cholesterol": "cholesterol", cholesterol: "cholesterol",
  pcos: "pcos", pcod: "pcos",
};

/** Every condition the food rules, the targets or the questions know by name. */
export const KNOWN_CONDITIONS: ReadonlySet<string> = new Set([...Object.values(CONDITIONS), "heart"]);

const FLAGS: Record<string, "pregnant" | "breastfeeding"> = {
  pregnancy: "pregnant", pregnant: "pregnant",
  breastfeeding: "breastfeeding", "breast feeding": "breastfeeding", lactating: "breastfeeding",
};

export type ConditionClass =
  | { kind: "condition"; typed: false; condition: string }
  | { kind: "condition"; typed: true; text: string }
  | { kind: "flag"; flag: "pregnant" | "breastfeeding" };

/** A typed condition we do not know is kept as text and sends the plan to a dietitian (AC-ONB-14). */
export function classifyCondition(input: string): ConditionClass | null {
  if (typeof input !== "string") return null;
  const text = input.trim();
  if (text === "") return null;
  const key = text.toLowerCase().replace(/\s+/g, " ");
  if (Object.hasOwn(FLAGS, key)) return { kind: "flag", flag: FLAGS[key] };
  if (Object.hasOwn(CONDITIONS, key)) return { kind: "condition", typed: false, condition: CONDITIONS[key] };
  return { kind: "condition", typed: true, text };
}

// How people write the conditions the food rules know, and what looks like one but is not (MYAI-057)
const WRITTEN: [string, RegExp, RegExp?][] = [
  ["kidney", /\b(ckd|kidneys?|renal|nephr\w*|dialysis|creatinine)\b|किडनी|गुर्दे/, /\bstones?\b/],
  ["diabetes", /diabet|\bt[12]dm\b|\bsugar\b|मधुमेह|डायबिटीज|शुगर/, /\blow\b|insipidus/],
  ["hypertension", /hypertens|\bbp\b|\bblood pressure\b|बीपी|रक्तचाप/, /\blow\b/],
  ["thyroid", /thyroid|थायर/],
  ["cholesterol", /cholest|lipid|triglycerid/],
  ["pcos", /\bpco[sd]\b|polycystic ovar/],
  ["heart", /\b(heart|cardiac|coronary|angina)\b/],
];

/** The conditions named in typed text. The text itself is kept as well: a dietitian needs words such as "stage 4". */
export function conditionsInText(texts: string[]): string[] {
  const found = new Set<string>();
  for (const part of texts.flatMap((t) => t.toLowerCase().replace(/\./g, "").split(/[,;/&+\n]|\b(?:and|but|with)\b/))) {
    if (/^\s*(no|not|nil|without)\b|\bfamily history\b/.test(part)) continue;
    for (const [condition, is, isNot] of WRITTEN) if (is.test(part) && !isNot?.test(part)) found.add(condition);
  }
  return [...found];
}

/** The picked conditions together with the ones the typed text names. */
export const withWritten = (conditions: string[], typed: string[]): string[] => [...new Set([...conditions, ...conditionsInText(typed)])];

/** Pregnancy and breastfeeding are offered only where they make sense (AC-ONB-15). */
export function flagsOffered(sex: Sex, ageYears: number): ("pregnant" | "breastfeeding")[] {
  return sex !== "male" && ageYears >= 12 && ageYears <= 55 ? ["pregnant", "breastfeeding"] : [];
}
