import { RuleBasedEngine } from "../ai/rule-based/engine";
import { requireCustomer } from "../auth/current-user";
import { sampleIngredients } from "../domain/sample-ingredients";
import { onboardingContext } from "../onboarding/live-context";
import { adminClient } from "../supabase/admin";
import { userClient } from "../supabase/server";
import { createPlanGeneration, type GenerationOutcome } from "./generation";
import { createSupabasePlanStore, planDbFrom } from "./supabase-port";

const OPEN = ["validated", "pending_dietitian_review", "confirmed", "in_progress", "completed"];

/**
 * Makes the signed-in customer's plan on the real database. The household comes from the session (`onboardingContext`), never from a
 * form. What the customer's own session reads (their answers, whether a plan already exists) uses their client, so row-level security
 * applies; the plan itself is written with the server key, because a customer may not write plans directly (migration 0016).
 * If the server key is not set up, nothing is written and the outcome is `save_failed`.
 */
export async function generateMyPlan(): Promise<GenerationOutcome> {
  const me = await requireCustomer();
  const onboarding = await onboardingContext();
  const user = planDbFrom(await userClient());

  let admin;
  try {
    admin = planDbFrom(adminClient());
  } catch {
    return { status: "save_failed" };
  }
  const adminStore = createSupabasePlanStore({ db: admin, ingredients: sampleIngredients, actorId: me.id });

  const generation = createPlanGeneration({
    buildDraft: (householdId, planStart) => onboarding.service.buildDraft(householdId, planStart),
    findPlan: async (householdId, startDate) => {
      const { data, error } = await user.select("meal_plans", { household_id: householdId, start_date: startDate });
      if (error) throw new Error("plan_unavailable");
      return (data ?? []).find((p) => OPEN.includes(p.status as string))?.id as string | null ?? null;
    },
    savePlan: (payload) => adminStore.savePlan(payload),
    writeLog: async (rows) => {
      const { error } = await admin.insert("validation_log", rows.map((r) => ({ ...r })));
      return !error;
    },
    engine: new RuleBasedEngine(),
    ingredients: sampleIngredients,
  });
  return generation.run(onboarding.householdId);
}
