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

/** Pregnancy and breastfeeding are offered only where they make sense (AC-ONB-15). */
export function flagsOffered(sex: Sex, ageYears: number): ("pregnant" | "breastfeeding")[] {
  return sex === "female" && ageYears >= 12 && ageYears <= 55 ? ["pregnant", "breastfeeding"] : [];
}
