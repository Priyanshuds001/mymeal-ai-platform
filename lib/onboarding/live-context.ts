import { requireCustomer } from "../auth/current-user";
import { userClient } from "../supabase/server";
import { onboardingFrom } from "./context-from-client";

export { saveRefusal } from "./context-from-client";

/**
 * The signed-in customer's household on the real database, for the web app (spec 004 part 2b). The person comes from the session cookie;
 * everything else is shared with the native apps in `context-from-client.ts`.
 */
export async function onboardingContext() {
  await requireCustomer();
  return onboardingFrom(await userClient());
}
