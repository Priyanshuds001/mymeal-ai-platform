import type { AiEngine } from "../ai/engine";
import type { Ingredient } from "../domain/types";
import { confirmPlan, recordReview } from "./confirm";
import { indiaToday } from "./cutoff";
import type { PlanReviewPort } from "./ports";
import { mealKey } from "./plan";
import { applyPause, endPause, skipMeal, validatePause, type PauseCheck } from "./skip-pause";
import { applySwap, changePortion, swapOptions, type PortionSize, type SwapError, type SwapOption } from "./swap";
import type { PlanMeal, Review, ReviewPlan } from "./types";

export interface PlanReviewDeps {
  port: PlanReviewPort;
  engine: AiEngine;
  ingredients: Record<string, Ingredient>;
  now?: () => Date;
}

type Fail<E extends string> = { ok: false; error: E };

/** The plan-review use cases. Pure rules live in the sibling files; this wires them to storage. */
export function createPlanReviewService(deps: PlanReviewDeps) {
  const { port, engine, ingredients } = deps;
  const now = deps.now ?? (() => new Date());
  const offered = new Map<string, SwapOption[]>();

  const load = async (id: string): Promise<ReviewPlan | null> => port.load(id);
  const consentMap = async (plan: ReviewPlan) => {
    const entries = await Promise.all(plan.people.map(async (p) => [p.id, await port.hasConsent(p.id)] as const));
    const m = new Map(entries);
    return (id: string) => m.get(id) === true;
  };
  const persist = async (run: () => Promise<void>): Promise<true | false> => {
    try {
      await run();
      return true;
    } catch {
      return false;
    }
  };

  return {
    async swapOptions(planId: string, key: string): Promise<{ ok: true; options: SwapOption[] } | Fail<SwapError | "no_such_plan">> {
      const plan = await load(planId);
      if (!plan) return { ok: false, error: "no_such_plan" };
      const r = await swapOptions(plan, key, { engine, ingredients, now: now(), hasConsent: await consentMap(plan) });
      if (r.ok) offered.set(`${planId}:${key}`, r.options);
      return r;
    },

    /** The options may be minutes old and the plan may have changed since: `applySwap` checks everything again on the plan as it is now. */
    async chooseSwap(
      planId: string,
      key: string,
      index: number,
      actorId: string,
    ): Promise<{ ok: true } | Fail<SwapError | "no_such_plan" | "no_such_option" | "save_failed" | "option_mismatch" | "unsafe_option">> {
      const plan = await load(planId);
      if (!plan) return { ok: false, error: "no_such_plan" };
      const hasConsent = await consentMap(plan);
      let options = offered.get(`${planId}:${key}`);
      if (!options) {
        const r = await swapOptions(plan, key, { engine, ingredients, now: now(), hasConsent });
        if (!r.ok) return r;
        options = r.options;
      }
      const option = options[index];
      if (!option) return { ok: false, error: "no_such_option" };
      const applied = applySwap(plan, key, option, { actorId, now: now(), ingredients, hasConsent });
      if (!applied.ok) return applied;
      const { plan: next, record } = applied;
      if (!(await persist(() => port.saveSwap(next, record)))) return { ok: false, error: "save_failed" };
      offered.delete(`${planId}:${key}`);
      return { ok: true };
    },

    async setPortion(planId: string, key: string, personId: string, size: PortionSize, actorId: string) {
      const plan = await load(planId);
      if (!plan) return { ok: false as const, error: "no_such_plan" as const };
      const r = changePortion(plan, key, personId, size, { actorId, now: now(), ingredients, hasConsent: await consentMap(plan) });
      if (!r.ok) return r;
      if (!(await persist(() => port.saveSwap(r.plan, r.record)))) return { ok: false as const, error: "save_failed" as const };
      return { ok: true as const };
    },

    async skip(planId: string, key: string) {
      const plan = await load(planId);
      if (!plan) return { ok: false as const, error: "no_such_plan" as const };
      const r = skipMeal(plan, key, now());
      if (!r.ok) return r;
      if (!(await persist(() => port.savePlan(r.plan, { notifyCook: `skipped ${key}` })))) return { ok: false as const, error: "save_failed" as const };
      return { ok: true as const };
    },

    async pause(planId: string, range: { start: string; end: string }): Promise<{ ok: true } | Fail<Exclude<PauseCheck, { ok: true }>["error"] | "no_such_plan" | "save_failed">> {
      const plan = await load(planId);
      if (!plan) return { ok: false, error: "no_such_plan" };
      const existing = await port.pauses(plan.householdId);
      const check = validatePause({ ...range, today: indiaToday(now()), existing });
      if (!check.ok) return check;
      const pause = { id: `pause-${existing.length + 1}`, ...range };
      const r = applyPause(plan, pause, now());
      if (!(await persist(() => port.savePlan(r.plan, { pause, notifyCook: r.notifyCook ? `paused ${range.start} to ${range.end}` : undefined })))) return { ok: false, error: "save_failed" };
      return { ok: true };
    },

    async endPause(planId: string, pauseId: string, newEnd: string | null) {
      const plan = await load(planId);
      if (!plan) return { ok: false as const, error: "no_such_plan" as const };
      const pause = (await port.pauses(plan.householdId)).find((p) => p.id === pauseId);
      if (!pause) return { ok: false as const, error: "no_such_pause" as const };
      const eligible = await consentMap(plan);
      const r = endPause(plan, pause, newEnd, now(), eligible);
      if (!(await persist(() => port.savePlan(r.plan)))) return { ok: false as const, error: "save_failed" as const };
      return { ok: true as const, resumed: r.resumedCount };
    },

    async confirm(planId: string, by: string): Promise<{ ok: true } | { ok: false; error: string; reasons?: string[] }> {
      const plan = await load(planId);
      if (!plan) return { ok: false, error: "no_such_plan" };
      const r = confirmPlan(plan, by, now(), await consentMap(plan));
      if (!r.ok) return r;
      if (r.record && !(await persist(() => port.savePlan(r.plan, { confirm: r.record! })))) return { ok: false, error: "save_failed" };
      return { ok: true };
    },

    async review(planId: string, review: Review, reviewerHouseholdId: string | null) {
      const plan = await load(planId);
      if (!plan) return { ok: false as const, error: "no_such_plan" as const };
      const r = recordReview(plan, review, reviewerHouseholdId);
      if (!r.ok) return r;
      if (!(await persist(() => port.savePlan(r.plan)))) return { ok: false as const, error: "save_failed" as const };
      return { ok: true as const };
    },

    /** AC-PLN-24: meals of anyone whose consent is no longer on record are held, wherever the plan stands. */
    async heldMeals(planId: string): Promise<PlanMeal[]> {
      const plan = await load(planId);
      if (!plan) return [];
      const has = await consentMap(plan);
      return plan.meals.filter((m) => !m.skip && m.personIds.some((id) => !has(id)));
    },
  };
}

export { mealKey };
