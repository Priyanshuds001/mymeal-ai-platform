import type { PlanReviewPort } from "./ports";
import type { ConfirmRecord, Pause, ReviewPlan, SwapRecord } from "./types";

/** An in-memory port. A failed save changes nothing, like a rolled-back transaction. */
export class MemoryReviewPort implements PlanReviewPort {
  swaps: SwapRecord[] = [];
  notices: string[] = [];
  confirmRecords: ConfirmRecord[] = [];
  pauseRows: Pause[] = [];
  consent: Set<string>;
  failNextSave = false;
  private plan: ReviewPlan;

  constructor(plan: ReviewPlan) {
    this.plan = plan;
    this.consent = new Set(plan.people.map((p) => p.id));
  }

  stored = () => this.plan;
  /** Test hook: change the stored plan behind the service's back, like a customer editing their profile in another tab. */
  replace = (plan: ReviewPlan) => {
    this.plan = plan;
  };
  load = async (id: string) => (id === this.plan.id ? this.plan : null);
  pauses = async () => this.pauseRows;
  hasConsent = async (id: string) => this.consent.has(id);

  private fail() {
    if (this.failNextSave) {
      this.failNextSave = false;
      throw new Error("database unavailable");
    }
  }

  saveSwap = async (plan: ReviewPlan, record: SwapRecord) => {
    this.fail();
    this.plan = plan;
    this.swaps.push(record);
  };

  savePlan = async (plan: ReviewPlan, extra: { pause?: Pause; confirm?: ConfirmRecord; notifyCook?: string } = {}) => {
    this.fail();
    this.plan = plan;
    if (extra.pause) this.pauseRows.push(extra.pause);
    if (extra.confirm) this.confirmRecords.push(extra.confirm);
    if (extra.notifyCook) this.notices.push(extra.notifyCook);
  };
}
