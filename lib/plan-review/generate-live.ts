import { RuleBasedEngine } from "../ai/rule-based/engine";
import { requireCustomer } from "../auth/current-user";
import { loadPlanLimits } from "../domain/load-limits";
import { sampleIngredients } from "../domain/sample-ingredients";
import { onboardingFrom } from "../onboarding/context-from-client";
import { adminClient } from "../supabase/admin";
import { userClient } from "../supabase/server";
import { plannerFor } from "./planner";
import { createPlanGeneration, type GenerationOutcome, type ServiceDates } from "./generation";
import { createSupabasePlanStore, planDbFrom, type PlanClient } from "./supabase-port";

const OPEN = ["validated", "pending_dietitian_review", "confirmed", "in_progress", "completed"];

/**
 * Makes a customer's plan on the real database. `client` is the customer's own client (their cookie on the web, their token from a
 * phone), so what they read is protected by row-level security and the household comes from their session, never from a form.
 * The plan itself is written with the server key, because a customer may not write plans directly (migration 0016).
 * If the server key is not set up, nothing is written and the outcome is `save_failed`.
 */
export async function generatePlanFor(client: PlanClient, userId: string, dates?: ServiceDates): Promise<GenerationOutcome> {
  const onboarding = await onboardingFrom(client);
  const user = planDbFrom(client);

  let admin;
  const rules = new RuleBasedEngine();
  try {
    admin = planDbFrom(adminClient());
  } catch {
    return { status: "save_failed" };
  }
  const adminStore = createSupabasePlanStore({ db: admin, ingredients: sampleIngredients, actorId: userId });

  const limits = await loadPlanLimits(client);
  const generation = createPlanGeneration({
    healthStamp: async (householdId) => {
      const { data, error } = await adminClient().rpc("household_health_stamp", { p_household: householdId });
      if (error || typeof data !== "string") throw new Error("plan_unavailable");
      return data;
    },
    switchedOff: async () => !limits.generation,
    buildDraft: (householdId, planStart) => onboarding.service.buildDraft(householdId, planStart),
    findPlan: async (householdId, startDate) => {
      const { data, error } = await user.select("meal_plans", { household_id: householdId, start_date: startDate });
      if (error) throw new Error("plan_unavailable");
      return (data ?? []).find((p) => OPEN.includes(p.status as string))?.id as string | null ?? null;
    },
    confirmedWeeks: async (householdId) => {
      const { data, error } = await user.select("meal_plans", { household_id: householdId, status: ["confirmed", "in_progress"] });
      if (error) throw new Error("plan_unavailable");
      return (data ?? []).map((p) => ({ planId: p.id as string, startDate: p.start_date as string, endDate: p.end_date as string }));
    },
    savePlan: (payload) => adminStore.savePlan(payload),
    writeLog: async (rows) => {
      const { error } = await admin.insert("validation_log", rows.map((r) => ({ ...r })));
      return !error;
    },
    engine: rules,
    plannerFor: (householdId, draft) => plannerFor({ apiKey: process.env.GROQ_API_KEY, user, admin, fallback: rules, ingredients: sampleIngredients }, householdId, draft),
    ingredients: sampleIngredients,
  });
  return generation.run(onboarding.householdId, dates);
}

/** The web app's version: the person comes from the session cookie. */
export async function generateMyPlan(): Promise<GenerationOutcome> {
  const me = await requireCustomer();
  return generatePlanFor(await userClient(), me.id);
}
