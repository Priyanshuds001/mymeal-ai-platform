import { planDbFrom, type PlanClient } from "../plan-review/supabase-port";
import { createOnboardingService, indiaToday } from "./service";
import { createSubmit } from "./submit";
import { SupabaseOnboardingPort, type FlushResult } from "./supabase-port";

/**
 * The household of the person whose Supabase client this is (spec 004 part 2b, shared with the native apps by spec 012).
 * The household and the account holder come from the session behind the client, never from a form: `start_household` finds them, or
 * creates them the first time. The caller has already checked who is signed in; the database's row-level security checks again.
 *
 * One context serves one request. The rules collect what they save, and `finish()` writes it in a single transaction (AC-ONB-36).
 * Callers must call `finish()` after the rules have run, whether or not they were refused: a ticked consent box is a decision even
 * when another field is wrong.
 */
export async function onboardingFrom(client: PlanClient) {
  const db = planDbFrom(client);
  const started = await db.rpc("start_household", { p_name: "My home" });
  const ids = started.data as { household_id?: string; holder_id?: string } | null;
  if (started.error || !ids?.household_id || !ids.holder_id) throw new Error("onboarding_unavailable");
  const port = new SupabaseOnboardingPort({ db, householdId: ids.household_id });
  const service = createOnboardingService({ port });
  const submit = createSubmit({ service, port });
  return { submit, service, householdId: ids.household_id, holderId: ids.holder_id, today: indiaToday, finish: () => port.flush() };
}

export type OnboardingContext = Awaited<ReturnType<typeof onboardingFrom>>;

const WORDS: Record<Exclude<FlushResult, { ok: true }>["error"], string> = {
  stale: "Your details were changed in another window. Please reload this page and try again.",
  no_consent: "We need your permission to use your health data to plan meals.",
  save_failed: "We could not save that. Nothing was changed. Please try again.",
};

/** The plain sentence for a refused save. Never the database's own text. */
export const saveRefusal = (r: Exclude<FlushResult, { ok: true }>): string => WORDS[r.error];
