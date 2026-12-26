import { medicalWeekStarted } from "./swap";
import type { ReviewPlan } from "./types";

/** AC-MSG-01 (spec 023): a screen says the cook knows only when a cook is assigned. */
export const withCookTold = (sentence: string, hasCook: boolean, told = "Your cook has been told."): string => (hasCook ? `${sentence} ${told}` : sentence);

/** MYAI-064: changing a week our team checked sends all of it back to them (AC-PLN-23). Null when a change has no such effect. */
export const changeNote = (plan: ReviewPlan, now: Date): string | null =>
  plan.medicalFlag && plan.status !== "pending_dietitian_review" && plan.status !== "rejected" && !medicalWeekStarted(plan, now)
    ? "Our team has checked this week. If you change a dish or a portion, they check the whole week again, and your cook does not see it until it is approved and you confirm it again."
    : null;

export const afterChange = (done: string, note: string | null): string => (note ? `${done} Our team now checks the week again. We will tell you when you can confirm it.` : done);
