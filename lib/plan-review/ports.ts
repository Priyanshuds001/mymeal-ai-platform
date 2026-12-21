import type { ConfirmRecord, Pause, ReviewPlan, SwapRecord } from "./types";

/** What the service needs from storage. Part 2 supplies the Supabase version; every write here must be one transaction. */
export interface PlanReviewPort {
  load(planId: string): Promise<ReviewPlan | null>;
  pauses(householdId: string): Promise<Pause[]>;
  /** True if the person's latest consent record is "given" (004). */
  hasConsent(personId: string): Promise<boolean>;
  /** AC-PLN-10: the plan change and the evidence row are saved together or not at all. */
  saveSwap(plan: ReviewPlan, record: SwapRecord): Promise<void>;
  /** Skip, pause, resume, confirm and review all save the plan plus whatever they produced, in one transaction. */
  savePlan(plan: ReviewPlan, extra?: { pause?: Pause; confirm?: ConfirmRecord; notifyCook?: string }): Promise<void>;
}
