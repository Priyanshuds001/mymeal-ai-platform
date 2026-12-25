import type { MealSlot } from "../ai/types";
import { canConfirm, customerStatus, isOutdated } from "./confirm";
import { fastCovers } from "../domain/safety";
import { cutoffInstant, indiaToday, isBeforeCutoff, mealDate } from "./cutoff";
import { mealKey } from "./plan";
import { unskipMeal } from "./skip-pause";
import { isHeld } from "./recheck";
import type { PlanMeal, ReviewPlan } from "./types";

/** What the Weekly plan, Today's meals and Skip screens show (AC-PLN-02, 14, 22). Pure: the screens only draw it. */

const SLOTS: MealSlot[] = ["breakfast", "lunch", "snack", "dinner"];

export interface ViewContext {
  now: Date;
  hasConsent: (personId: string) => boolean;
}

export interface MealCard {
  key: string;
  slot: MealSlot;
  name: string;
  eaters: { personId: string; name: string; portion: number }[];
  fasting: boolean;
  skipped: boolean;
  skippedBecause: "skipped" | "paused" | null;
  /** Spec 029: not shown to the cook until it has been checked again. */
  held: boolean;
  /** The cook is told about a change after confirmation. */
  changedAfterConfirm: boolean;
  /** Swap and portion changes. */
  canChange: boolean;
  canSwap: boolean;
  canSkip: boolean;
  /** The customer skipped it and may still put it back. */
  canUndoSkip: boolean;
  /** Why the controls are off, in words for the customer; null when they are on. */
  lockedReason: string | null;
}

export interface DayView {
  day: number;
  date: string;
  meals: MealCard[];
}

export interface WeekView {
  planId: string;
  status: string;
  /** AC-PLN-43: it can never be confirmed; the customer should make a new plan. */
  outdated: boolean;
  confirmed: boolean;
  confirm: { enabled: boolean; reasons: string[] };
  /** AC-DIE-13: some or all of these dishes come from the fixed list, not the AI dietitian, and the screen says so. */
  standard: boolean;
  days: DayView[];
}

const order = (a: PlanMeal, b: PlanMeal) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot);

const CUTOFF_FORMAT = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" });

function cutoffSentence(date: string): string {
  return `Changes closed at 6 pm on ${CUTOFF_FORMAT.format(cutoffInstant(date))}, the evening before this meal. It will be cooked as planned.`;
}

function card(plan: ReviewPlan, m: PlanMeal, ctx: ViewContext): MealCard {
  const date = mealDate(plan.startDate, m.day);
  const names = new Map(plan.people.map((p) => [p.id, p.name]));
  const closed = plan.status === "rejected";
  const before = isBeforeCutoff(date, ctx.now);
  const consentMissing = m.personIds.length === 0 || m.personIds.some((id) => !ctx.hasConsent(id));
  const running = plan.medicalFlag && (plan.status === "in_progress" || plan.status === "completed");

  let lockedReason: string | null = null;
  if (m.skip) lockedReason = m.skip.reason === "paused" ? "Paused" : "Skipped";
  else if (closed) lockedReason = "This plan was closed by our team";
  else if (!before) lockedReason = cutoffSentence(date);
  else if (consentMissing) lockedReason = "Waiting for consent to use health data";

  const canSkip = !m.skip && !closed && before;
  const canChange = !m.skip && !closed && before && !consentMissing;
  const canSwap = canChange && plan.status !== "pending_dietitian_review" && !running;

  return {
    key: mealKey(m),
    slot: m.slot,
    name: m.name,
    eaters: m.personIds.map((id) => ({ personId: id, name: names.get(id) ?? id, portion: m.portions[id] })),
    fasting: m.personIds.some((id) => plan.fasting.some((f) => f.memberId === id && f.day === m.day && fastCovers(f, m.slot))),
    skipped: !!m.skip,
    skippedBecause: m.skip?.reason ?? null,
    held: !m.skip && date >= indiaToday(ctx.now) && (isHeld(plan, m) || (plan.status === "pending_dietitian_review" && !!plan.confirmedAt)),
    changedAfterConfirm: !!m.changedAfterConfirm,
    canChange,
    canSwap,
    canSkip,
    canUndoSkip: !!m.skip && unskipMeal(plan, mealKey(m), ctx.now, ctx.hasConsent).ok,
    lockedReason,
  };
}

export function buildWeekView(plan: ReviewPlan, ctx: ViewContext): WeekView {
  const byDay = new Map<number, PlanMeal[]>();
  for (const m of plan.meals) byDay.set(m.day, [...(byDay.get(m.day) ?? []), m]);
  const confirmed = plan.status === "confirmed" || plan.status === "in_progress" || plan.status === "completed";
  const c = canConfirm(plan, ctx.hasConsent, ctx.now);
  return {
    planId: plan.id,
    status: customerStatus(plan, ctx.now),
    outdated: isOutdated(plan, ctx.now),
    confirmed,
    standard: plan.meals.some((m) => m.engineVersion?.startsWith("rule-based")),
    confirm: { enabled: c.ok, reasons: c.ok ? [] : c.reasons },
    days: [...byDay.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([day, meals]) => ({ day, date: mealDate(plan.startDate, day), meals: meals.sort(order).map((m) => card(plan, m, ctx)) })),
  };
}

export function todaysMeals(plan: ReviewPlan, ctx: ViewContext): { date: string; meals: MealCard[] } {
  const date = indiaToday(ctx.now);
  const day = buildWeekView(plan, ctx).days.find((d) => d.date === date);
  return { date, meals: day?.meals ?? [] };
}
