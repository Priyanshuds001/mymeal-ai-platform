import type { PlanDb } from "./supabase-port";

const OPEN = ["validated", "pending_dietitian_review", "confirmed", "in_progress", "completed"];
const AGREED = ["confirmed", "in_progress", "completed"];

/**
 * The plan a family already has for a start date, so asking twice does not make two. A plan that can never be confirmed does not count
 * (AC-PLN-43), nor does one of another length they have not agreed to (MYAI-073). Saving a new plan closes one that can never be confirmed (`save_generated_plan`, 0104). `user` reads as the customer; only the server may ask `admin`.
 */
export async function findOpenPlan({ user, admin }: { user: Pick<PlanDb, "select">; admin: Pick<PlanDb, "rpc"> }, householdId: string, startDate: string, endDate: string): Promise<string | null> {
  const { data, error } = await user.select("meal_plans", { household_id: householdId, start_date: startDate });
  if (error) throw new Error("plan_unavailable");
  for (const plan of (data ?? []).filter((p) => OPEN.includes(p.status as string) && (AGREED.includes(p.status as string) || p.confirmed_at || p.end_date === endDate))) {
    const outdated = await admin.rpc("plan_outdated", { p_plan: plan.id });
    if (outdated.error || typeof outdated.data !== "boolean") throw new Error("plan_unavailable");
    if (!outdated.data) return plan.id as string;
  }
  return null;
}
