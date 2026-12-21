import { createOnboardingService, indiaToday } from "./service";
import { createSubmit } from "./submit";
import { MemoryOnboardingPort } from "./test-helpers";

/**
 * The household the screens work on until the Supabase adapter exists (spec 004, part 2).
 * It lives in memory on the server, is shared by everyone who opens the preview, and is lost on restart.
 * It refuses to run in production so sample data can never stand in for real customers.
 *
 * To replace: build `OnboardingPort` on Supabase, take the household and account holder from the signed-in session
 * (spec 003, `decideAccess`), and delete this file.
 */
export const DEMO_HOUSEHOLD_ID = "demo-household";
export const DEMO_HOLDER_ID = "demo-account-holder";

type Context = ReturnType<typeof build>;

function build() {
  const port = new MemoryOnboardingPort();
  port.households.set(DEMO_HOUSEHOLD_ID, {
    id: DEMO_HOUSEHOLD_ID,
    mealsWanted: [],
    visitWindows: [],
    cuisines: [],
    members: [{ id: DEMO_HOLDER_ID, name: "Asha", isAccountHolder: true, relation: "self" }],
  });
  const service = createOnboardingService({ port });
  const submit = createSubmit({ service, port });
  return { port, service, submit, householdId: DEMO_HOUSEHOLD_ID, holderId: DEMO_HOLDER_ID, today: indiaToday };
}

export function customerContext(): Context {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Onboarding is not connected to the database yet: the Supabase adapter is part 2 of spec 004.");
  }
  const g = globalThis as { __mymealOnboardingDev?: Context };
  g.__mymealOnboardingDev ??= build();
  return g.__mymealOnboardingDev;
}
