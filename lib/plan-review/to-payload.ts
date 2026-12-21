import type { FastingDay, StoredPlan } from "../ai/types";
import { mealDate } from "./cutoff";

/**
 * A plan the generator made (spec 005), as the JSON `mymeal.save_generated_plan` takes (migration 0016). Pure. The database stamps
 * each meal's `checked_at` itself, and refuses a person outside the household, so nothing here claims a check happened.
 */
export interface SavePayload {
  household_id: string;
  start_date: string;
  end_date: string;
  status: string;
  medical_flag: boolean;
  engine_version: string;
  prompt_version: string;
  defaults: StoredPlan["defaults"];
  skipped_members: StoredPlan["skipped"];
  reasons: string[];
  fasting: FastingDay[];
  open_unsafe_flags: number;
  meals: {
    slot_date: string;
    slot: string;
    engine_version: string;
    prompt_version: string;
    recipe: {
      name: string;
      method: string;
      prep_minutes: number;
      oil_level: string;
      spice: string;
      packed: boolean;
      engine_version: string;
      prompt_version: string;
      lines: { ingredient_id: string; grams: number }[];
    };
    eaters: { profile_id: string; portion: number }[];
  }[];
}

export function toSavePayload(plan: StoredPlan, opts: { fasting: FastingDay[]; medicalFlag?: boolean }): SavePayload {
  if (plan.status === "rejected") throw new Error("A rejected plan is never saved");
  const last = plan.meals.reduce((d, m) => Math.max(d, m.day), 0);
  return {
    household_id: plan.householdId,
    start_date: plan.startDate,
    end_date: mealDate(plan.startDate, last),
    status: plan.status,
    medical_flag: opts.medicalFlag === true || plan.status === "pending_dietitian_review",
    engine_version: plan.engineVersion,
    prompt_version: plan.promptVersion,
    defaults: plan.defaults,
    skipped_members: plan.skipped,
    reasons: plan.reviewReasons,
    fasting: opts.fasting,
    open_unsafe_flags: 0,
    meals: plan.meals.map((m) => ({
      slot_date: mealDate(plan.startDate, m.day),
      slot: m.slot,
      engine_version: m.engineVersion,
      prompt_version: m.promptVersion,
      recipe: {
        name: m.name,
        method: m.method,
        prep_minutes: m.prepMinutes,
        oil_level: m.oilLevel,
        spice: m.spice,
        packed: m.packed,
        engine_version: m.engineVersion,
        prompt_version: m.promptVersion,
        lines: m.lines.map((l) => ({ ingredient_id: l.ingredientId, grams: l.grams })),
      },
      eaters: m.personIds.map((id) => ({ profile_id: id, portion: m.portions[id] })),
    })),
  };
}
