import { requireCustomer } from "../auth/current-user";
import { planDbFrom } from "../plan-review/supabase-port";
import { userClient } from "../supabase/server";
import { createOnboardingService, indiaToday } from "./service";
import { createSubmit } from "./submit";
import { SupabaseOnboardingPort, type FlushResult } from "./supabase-port";

/**
 * The signed-in customer's household on the real database (spec 004 part 2b). The household and the account holder come from the
 * session, never from a form: `start_household` finds them, or creates them the first time.
 *
 * One context serves one request. The rules collect what they save, and `finish()` writes it in a single transaction (AC-ONB-36).
 * Actions must call `finish()` after the rules have run, whether or not they were refused: a ticked consent box is a decision even
 * when another field is wrong.
 */
export async function onboardingContext() {
  await requireCustomer();
  const db = planDbFrom(await userClient());
  const started = await db.rpc("start_household", { p_name: "My home" });
  const ids = started.data as { household_id?: string; holder_id?: string } | null;
  if (started.error || !ids?.household_id || !ids.holder_id) throw new Error("onboarding_unavailable");
  const port = new SupabaseOnboardingPort({ db, householdId: ids.household_id });
  const service = createOnboardingService({ port });
  const submit = createSubmit({ service, port });
  return { submit, service, householdId: ids.household_id, holderId: ids.holder_id, today: indiaToday, finish: () => port.flush() };
}

const WORDS: Record<Exclude<FlushResult, { ok: true }>["error"], string> = {
  stale: "Your details were changed in another window. Please reload this page and try again.",
  no_consent: "We need your permission to use your health data to plan meals.",
  save_failed: "We could not save that. Nothing was changed. Please try again.",
};

/** The plain sentence for a refused save. Never the database's own text. */
export const saveRefusal = (r: Exclude<FlushResult, { ok: true }>): string => WORDS[r.error];
