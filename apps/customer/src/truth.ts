import { indiaToday } from "@core/plan-review/cutoff";
import { supabase } from "./supabase";

/** AC-MSG-01: whether this home has a cook who can be told. When it cannot be read, no screen claims one. */
export async function hasCook(householdId: string | null | undefined): Promise<boolean> {
  if (!householdId) return false;
  const { data, error } = await supabase.rpc("has_cook", { p_household: householdId });
  return !error && data === true;
}

/** AC-MSG-02: the people a current plan feeds. */
export async function plannedPeople(householdId: string | null | undefined): Promise<Set<string>> {
  if (!householdId) return new Set();
  const { data, error } = await supabase.from("meal_plans").select("meals(meal_eaters(profile_id))").eq("household_id", householdId)
    .in("status", ["validated", "pending_dietitian_review", "confirmed", "in_progress"]).gte("end_date", indiaToday(new Date()));
  if (error) return new Set();
  const plans = (data ?? []) as unknown as { meals: { meal_eaters: { profile_id: string }[] }[] }[];
  return new Set(plans.flatMap((p) => p.meals.flatMap((m) => m.meal_eaters.map((e) => e.profile_id))));
}
