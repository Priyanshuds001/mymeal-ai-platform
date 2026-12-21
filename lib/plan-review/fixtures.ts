import { generatePlan } from "../ai/generate-plan";
import { household, member, START } from "../ai/fixtures";
import { RuleBasedEngine } from "../ai/rule-based/engine";
import { memoryPorts } from "../ai/test-helpers";
import type { HouseholdDraft } from "../ai/types";
import { sampleIngredients } from "../domain/sample-ingredients";
import { fromStoredPlan } from "./plan";
import type { ReviewPlan } from "./types";

export const ingredients = sampleIngredients;
export { START };

/** 2026-12-19 15:30 India time: before the cut-off for the 21st (6 pm on the 20th). */
export const EARLY = new Date("2026-12-19T10:00:00Z");
/** 2026-12-20 18:30 India time: after the cut-off for the 21st. */
export const LATE = new Date("2026-12-20T13:00:00Z");

export const rohan = () =>
  member({ id: "rohan", name: "Rohan", isAccountHolder: false, sex: "male", ageYears: 34, heightCm: 178, weightKg: 80, targetWeightKg: 75, activity: "moderate" });

export const couple = (over: Partial<HouseholdDraft> = {}) => household({ members: [member(), rohan()], ...over });

/** A real plan made by the rule-based engine and turned into a reviewable plan. */
export async function makePlan(h: HouseholdDraft = household(), over: Partial<ReviewPlan> = {}): Promise<ReviewPlan> {
  const result = await generatePlan(h, new RuleBasedEngine(), memoryPorts(), { ingredients, startDate: START });
  if (result.status !== "validated" && result.status !== "pending_dietitian_review") throw new Error(`fixture plan failed: ${result.status}`);
  return { ...fromStoredPlan(result.plan, h), ...over };
}

export const engine = () => new RuleBasedEngine();
