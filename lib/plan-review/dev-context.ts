import { generatePlan } from "../ai/generate-plan";
import { household, member } from "../ai/fixtures";
import { RuleBasedEngine } from "../ai/rule-based/engine";
import { memoryPorts } from "../ai/test-helpers";
import { sampleIngredients } from "../domain/sample-ingredients";
import { DEMO_HOLDER_ID } from "../onboarding/dev-context";
import { indiaToday, mealDate } from "./cutoff";
import { fromStoredPlan } from "./plan";
import { createPlanReviewService } from "./service";
import { MemoryReviewPort } from "./test-helpers";

/**
 * The plan the screens work on until the Supabase adapter exists (spec 006, part 2).
 * It lives in memory on the server, is shared by everyone who opens the preview, and is lost on restart.
 * It refuses to run in production so a sample plan can never stand in for a real customer's.
 *
 * To replace: build `PlanReviewPort` on Supabase (every write one transaction, calling the 0010-0012 functions),
 * take the household and account holder from the signed-in session, and delete this file.
 */
export const DEMO_PLAN_HOLDER_ID = DEMO_HOLDER_ID;

export async function planContext() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Plan review is not connected to the database yet: the Supabase adapter is part 2 of spec 006.");
  }
  const g = globalThis as { __mymealPlanDev?: Promise<Awaited<ReturnType<typeof build>>> };
  g.__mymealPlanDev ??= build();
  return g.__mymealPlanDev;
}

async function build() {
  const now = new Date();
  // starts the day after tomorrow, so the first days can still be changed before their 6 pm cut-off
  const startDate = mealDate(indiaToday(now), 2);
  const draft = household({
    id: "demo-household",
    members: [member(), member({ id: "rohan", name: "Rohan", isAccountHolder: false, sex: "male", ageYears: 34, heightCm: 178, weightKg: 80, targetWeightKg: 75, activity: "moderate" })],
  });
  const result = await generatePlan(draft, new RuleBasedEngine(), memoryPorts(), { ingredients: sampleIngredients, startDate });
  if (result.status !== "validated" && result.status !== "pending_dietitian_review") throw new Error(`sample plan failed: ${result.status}`);
  const plan = fromStoredPlan(result.plan, draft);
  const port = new MemoryReviewPort(plan);
  const service = createPlanReviewService({ port, engine: new RuleBasedEngine(), ingredients: sampleIngredients });
  return {
    port,
    service,
    planId: plan.id,
    actorId: DEMO_PLAN_HOLDER_ID,
    now: () => new Date(),
    hasConsent: (id: string) => port.consent.has(id),
  };
}
