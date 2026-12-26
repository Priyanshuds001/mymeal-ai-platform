import type { MealSlot } from "../ai/types";
import { canConfirm, customerStatus, isOutdated } from "./confirm";
import { fastCovers } from "../domain/safety";
import { cutoffInstant, indiaToday, isBeforeCutoff, mealDate } from "./cutoff";
import { medicalWeekStarted, swapOpen } from "./swap";
import { mealKey } from "./plan";
import { unskipMeal } from "./skip-pause";
import { isHeld } from "./recheck";
import { planWords } from "./error-words";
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
  /** The dish or the portions can still change, so the meal's own page is worth opening. */
  canChange: boolean;
  /** Until the cook's visit starts (AC-PLN-51). */
  canSwap: boolean;
  /** Until 6 pm the evening before, like skipping. */
  canPortion: boolean;
  canSkip: boolean;
  /** The customer skipped it and may still put it back. */
  canUndoSkip: boolean;
  /** Why some or all controls are off, in words for the customer; null when they are on. */
  lockedReason: string | null;
}

export interface DayView {
  day: number;
  date: string;
  meals: MealCard[];
}

/** AC-DIE-13: a week with both kinds of dish says so, rather than denying the AI had a part in it. */
function madeBy(plan: ReviewPlan): string | null {
  const standard = plan.meals.filter((m) => m.engineVersion?.startsWith("rule-based")).length;
  if (standard === 0) return null;
  return plan.meals.some((m) => m.engineVersion && !m.engineVersion.startsWith("rule-based"))
    ? "Some dishes are from the AI dietitian. The rest are from our standard list."
    : "Standard plan, not made by the AI dietitian.";
}

export interface WeekView {
  planId: string;
  status: string;
  /** AC-PLN-43: it can never be confirmed; the customer should make a new plan. */
  outdated: boolean;
  confirmed: boolean;
  confirm: { enabled: boolean; reasons: string[] };
  /** AC-DIE-13: said when some or all of these dishes come from the fixed list, not the AI dietitian; null when the AI made them all. */
  madeBy: string | null;
  days: DayView[];
}

const order = (a: PlanMeal, b: PlanMeal) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot);

const CUTOFF_FORMAT = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" });

function cutoffSentence(date: string): string {
  return `Changes closed at 6 pm on ${CUTOFF_FORMAT.format(cutoffInstant(date))}, the evening before this meal. It will be cooked as planned.`;
}

const TIME_FORMAT = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });

function card(plan: ReviewPlan, m: PlanMeal, ctx: ViewContext): MealCard {
  const date = mealDate(plan.startDate, m.day);
  const names = new Map(plan.people.map((p) => [p.id, p.name]));
  const closed = plan.status === "rejected";
  const before = isBeforeCutoff(date, ctx.now);
  const consentMissing = m.personIds.length === 0 || m.personIds.some((id) => !ctx.hasConsent(id));
  const running = medicalWeekStarted(plan, ctx.now);

  const waiting = plan.status === "pending_dietitian_review";

  const canPortion = !m.skip && !closed && before && !consentMissing && !waiting && !running;
  const canSwap = !m.skip && !closed && !consentMissing && swapOpen(plan, m, ctx.now) && !waiting && !running;
  const canChange = canPortion || canSwap;

  let lockedReason: string | null = null;
  if (m.skip) lockedReason = m.skip.reason === "paused" ? "Paused" : "Skipped";
  else if (closed) lockedReason = "This plan was closed by our team";
  else if (!before && canSwap) lockedReason = m.swapClosesAt ? `You can swap this dish until ${TIME_FORMAT.format(new Date(m.swapClosesAt))}, when your cook's visit starts. It is too late to skip it or change portions.` : null;
  else if (!before && m.swapClosesAt !== undefined && !swapOpen(plan, m, ctx.now)) lockedReason = "It is too late to change this meal.";
  else if (!before) lockedReason = cutoffSentence(date);
  else if (consentMissing) lockedReason = "Waiting for consent to use health data";
  else if (running) lockedReason = planWords("plan_started");

  const canSkip = !m.skip && !closed && before;

  return {
    key: mealKey(m),
    slot: m.slot,
    name: m.name,
    eaters: m.personIds.map((id) => ({ personId: id, name: names.get(id) ?? id, portion: m.portions[id] })),
    fasting: m.personIds.some((id) => plan.fasting.some((f) => f.memberId === id && f.day === m.day && fastCovers(f, m.slot))),
    skipped: !!m.skip,
    skippedBecause: m.skip?.reason ?? null,
    held: !m.skip && !m.served && date >= indiaToday(ctx.now) && (isHeld(plan, m) || (plan.status === "pending_dietitian_review" && !!plan.confirmedAt)),
    changedAfterConfirm: !!m.changedAfterConfirm,
    canChange,
    canSwap,
    canPortion,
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
    madeBy: madeBy(plan),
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
