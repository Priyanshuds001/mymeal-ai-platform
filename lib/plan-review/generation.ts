import type { AiEngine } from "../ai/engine";
import { CUSTOMER_MESSAGE, generatePlan } from "../ai/generate-plan";
import type { Ports, ReviewQueueItem } from "../ai/ports";
import type { HouseholdDraft, StoredPlan, ValidationLogEntry } from "../ai/types";
import type { Ingredient } from "../domain/types";
import { indiaToday, mealDate } from "./cutoff";
import { firstStart, MAX_DAYS_AHEAD, slotsOpen } from "./start-date";
import type { DbErrorCode } from "./db-errors";
import { toSavePayload } from "./to-payload";

export const ALLERGY_WAITING_MESSAGE = "Our team needs to check an allergy you typed before we can plan safe meals. We will let you know, and then you can make your plan.";

/** One row of `mymeal.validation_log` (migration 0001). Written by the server only; staff read it (AI monitoring). */
export interface LogRow {
  rule_id: string;
  plan_id: string | null;
  ingredient: string | null;
  outcome: "blocked" | "escalated";
  detail: Record<string, unknown>;
}

/** A planner for one household, in place of `engine` (spec 020). */
export interface Planner {
  engine: AiEngine;
  /** Filled while planning: what the reviewer should check. Written by the model, not checked. */
  reviewNotes: string[];
  /** Spec 030: what the customer must answer first. While there are any, no plan is made. */
  questions?(): { personId: string; questionId: string }[];
  saveNotes(planId: string, notes: string[]): Promise<void>;
}

export interface GenerationDeps {
  /** The household's answers as the planner reads them, or null if they cannot be read. */
  buildDraft(householdId: string, planStart: string): Promise<HouseholdDraft | null>;
  /** The id of a plan that already starts on that date for this household, if any. */
  findPlan(householdId: string, startDate: string, endDate: string): Promise<string | null>;
  /** `mymeal.save_generated_plan`, service role: the whole plan in one transaction. */
  savePlan(payload: Record<string, unknown>): Promise<{ ok: true; planId: string } | { ok: false; error: DbErrorCode }>;
  /** Appends rows to the validation log. Returns false if they could not be written. */
  writeLog(rows: LogRow[]): Promise<boolean>;
  engine: AiEngine;
  plannerFor?(householdId: string, draft: HouseholdDraft): Promise<Planner | null>;
  /** True while an admin has weekly generation switched off (spec 018 AC-ADX-17). */
  switchedOff?(): Promise<boolean>;
  /** The weeks the customer already confirmed, so that no day is planned twice. */
  confirmedWeeks?(householdId: string): Promise<{ planId: string; startDate: string; endDate: string }[]>;
  ingredients: Record<string, Ingredient>;
  now?: () => Date;
  /** `mymeal.household_health_stamp`: saving refuses a plan whose answers changed after this was read (AC-SF2-03). */
  healthStamp?(householdId: string): Promise<string>;
}

/** The dates the customer chose. Both are optional: cooking then starts as soon as it can and has no last date. */
export interface ServiceDates {
  from?: string;
  until?: string | null;
}

export type GenerationOutcome =
  | { status: "bad_dates" }
  | { status: "saved"; planId: string; planStatus: "validated" | "pending_dietitian_review"; logWritten: boolean }
  | { status: "exists"; planId: string }
  | { status: "needs_input"; missing: string[] }
  | { status: "needs_answers"; questions: { personId: string; questionId: string }[] }
  | { status: "already_running" }
  | { status: "switched_off" }
  | { status: "engine_unavailable" }
  | { status: "rejected"; message: string }
  | { status: "save_failed" };

/** One generation per household and start date at a time, across requests in this server process. The database's own check is `findPlan`. */
const held = ((globalThis as { __mymealGenerating?: Set<string> }).__mymealGenerating ??= new Set<string>());

const logRow = (e: ValidationLogEntry, planId: string | null): LogRow => ({
  rule_id: e.rule,
  plan_id: planId,
  ingredient: e.ingredientId ?? null,
  outcome: e.outcome,
  detail: { day: e.day, slot: e.slot, personId: e.personId, text: e.detail },
});

/**
 * Makes and saves a household's plan (spec 005 + 006 part 2b). The generator is pure: it returns a plan or says why not.
 * This is the part that talks to storage. A plan the safety core passed is saved in one call; blocked dishes are logged against the
 * real plan id afterwards; a rejected plan is never saved and is escalated to staff through the log instead.
 */
export function createPlanGeneration(deps: GenerationDeps) {
  const now = deps.now ?? (() => new Date());

  return {
    async run(householdId: string, dates: ServiceDates = {}): Promise<GenerationOutcome> {
      if (await deps.switchedOff?.()) return { status: "switched_off" };
      const at = now();
      const today = indiaToday(at);
      const { from, until } = dates;
      if (from && (from < today || from > mealDate(today, MAX_DAYS_AHEAD))) return { status: "bad_dates" };
      if (until && until < (from ?? today)) return { status: "bad_dates" };
      // the meals wanted are only known from the answers, so the draft is read for the earliest day first and again if the day moves
      let startDate = from ?? today;
      const key = `${householdId}:${startDate}`;
      if (held.has(key)) return { status: "already_running" };
      held.add(key);
      try {
        const stamp = await deps.healthStamp?.(householdId);   // before the answers, so a later change is caught
        let draft = await deps.buildDraft(householdId, startDate);
        if (!draft) return { status: "needs_input", missing: ["household"] };

        // a meal too soon to cook is not planned, so a start today may have to move to tomorrow
        const earliest = firstStart(draft.mealsWanted, at);
        let start = startDate < earliest ? earliest : startDate;
        const weeks = (await deps.confirmedWeeks?.(householdId)) ?? [];
        let booked: (typeof weeks)[number] | undefined;
        // one confirmed week can follow another, so keep moving until the day is free
        for (let w; (w = weeks.find((x) => x.startDate <= start && start <= x.endDate)); ) {
          booked = w;
          start = mealDate(w.endDate, 1);
        }
        const nextBooked = weeks.map((w) => w.startDate).filter((d) => d > start).sort()[0];
        if (until && until < start) return booked ? { status: "exists", planId: booked.planId } : { status: "bad_dates" };

        let days = 1;
        while (days < 7 && (!until || mealDate(start, days) <= until) && (!nextBooked || mealDate(start, days) < nextBooked)) days++;
        const existing = await deps.findPlan(householdId, start, mealDate(start, days - 1));
        if (existing) return { status: "exists", planId: existing };
        if (start !== startDate) {
          startDate = start;
          draft = await deps.buildDraft(householdId, startDate);   // fasting days are counted from the start date
          if (!draft) return { status: "needs_input", missing: ["household"] };
        }

        const plans: StoredPlan[] = [];
        const entries: ValidationLogEntry[] = [];
        const items: ReviewQueueItem[] = [];
        const ports: Ports = {
          store: { savePlan: async (p) => void plans.push(p) },
          log: { record: async (e) => void entries.push(e) },
          queue: { enqueue: async (i) => void items.push(i) },
          lock: { acquire: () => true, release: () => {} },
          newId: () => crypto.randomUUID(),
        };

        // choosing a planner must never cost the customer their plan
        const planner = (await deps.plannerFor?.(householdId, draft).catch(() => null)) ?? null;
        const before = planner?.questions?.() ?? [];
        if (before.length) return { status: "needs_answers", questions: before };
        const result = await generatePlan(draft, planner?.engine ?? deps.engine, ports, { ingredients: deps.ingredients, startDate, days });
        const asked = planner?.questions?.() ?? [];
        if (asked.length) return { status: "needs_answers", questions: asked };
        if (result.status === "needs_input") return { status: "needs_input", missing: result.missing };
        if (result.status === "already_running") return { status: "already_running" };
        if (result.status === "engine_unavailable") return { status: "engine_unavailable" };

        if (result.status === "rejected") {
          // nothing partial is saved; staff see why through the log (no plan row exists to point at)
          const rows: LogRow[] = items.map((i) => ({
            rule_id: "GENERATION_REJECTED",
            plan_id: null,
            ingredient: null,
            outcome: "escalated",
            detail: { householdId: i.householdId, reason: i.reason, failures: i.failures },
          }));
          await deps.writeLog(rows.length ? rows : [{ rule_id: "GENERATION_REJECTED", plan_id: null, ingredient: null, outcome: "escalated", detail: { householdId } }]);
          // MYAI-016: nothing is being prepared while a typed allergy waits for a person to read it
          const waiting = draft.members.some((m) => (m.unmappedAllergies ?? []).length > 0);
          return { status: "rejected", message: waiting ? ALLERGY_WAITING_MESSAGE : CUSTOMER_MESSAGE };
        }

        const meals = result.plan.meals.filter((m) => slotsOpen(mealDate(startDate, m.day), [m.slot], at).length > 0);
        const payload = { ...toSavePayload({ ...result.plan, meals }, { fasting: draft.fasting ?? [] }), health_stamp: stamp };
        const saved = await deps.savePlan(payload as unknown as Record<string, unknown>);
        if (!saved.ok) return { status: "save_failed" };
        const logWritten = entries.length === 0 ? true : await deps.writeLog(entries.map((e) => logRow(e, saved.planId)));
        // only a flagged plan has a reviewer; a failed write must not undo a saved plan
        if (planner?.reviewNotes.length && result.status === "pending_dietitian_review") await planner.saveNotes(saved.planId, planner.reviewNotes).catch(() => {});
        return { status: "saved", planId: saved.planId, planStatus: result.status, logWritten };
      } finally {
        held.delete(key);
      }
    },
  };
}
