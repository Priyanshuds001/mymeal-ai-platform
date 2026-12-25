import { adminClient } from "@/lib/supabase/admin";
import { closeLastPage } from "./checkout";
import { gatewayEnv } from "./gateway";

/** The payment page a home opened last. Server only: no customer or staff member may read it. */
export async function lastPaymentPage(householdId: string) {
  const { data, error } = await adminClient().rpc("last_payment_page", { p_household: householdId }).maybeSingle<{ link_id: string; waiting: boolean }>();
  if (error) throw error;
  return data && { linkId: data.link_id, waiting: data.waiting };
}

/** Closes a home's open payment page before its plan is cancelled, so nobody pays for a cancelled plan (AC-SUB-18). The caller checks who asks. */
export async function closeHomePage(householdId: string): Promise<"closed" | "payment_received" | "gateway_error"> {
  const env = gatewayEnv();
  if (!env) return "closed"; // payments are not set up: no page can have been opened
  try {
    return await closeLastPage(await lastPaymentPage(householdId), env);
  } catch {
    return "gateway_error";
  }
}
