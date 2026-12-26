import type { SubStatus } from "@core/billing/lifecycle";
import { supabase } from "./supabase";

type PlanRow = { status: SubStatus; trial_ends_on: string | null; period_ends_on: string | null };

/** The household's newest subscription, for "Choose a plan" on Home and Profile (AC-SUB-04). Null when it could not be read. */
export async function readPlanRows(householdId: string | null | undefined): Promise<PlanRow[] | null> {
  if (!householdId) return null;
  const r = await supabase.from("subscriptions").select("status,trial_ends_on,period_ends_on").eq("household_id", householdId).order("created_at", { ascending: false }).limit(1);
  return r.error ? null : ((r.data ?? []) as PlanRow[]);
}
