import { describe, expect, it } from "vitest";
import { EARLY, LATE, couple, engine, ingredients, makePlan } from "./fixtures";
import { mealKey } from "./plan";
import { createPlanActions, type ActionStore } from "./plan-actions";
import { planWords } from "./error-words";
import type { LoadedPlan } from "./from-rows";
import type { ReviewPlan } from "./types";

function setup(plan: ReviewPlan, opts: { over?: Partial<ActionStore>; offer?: ActionStore["offerSwaps"]; now?: Date; consent?: boolean } = {}) {
  const calls: { fn: string; args: unknown[] }[] = [];
  const mealIds: Record<string, string> = Object.fromEntries(plan.meals.map((m) => [mealKey(m), `row-${mealKey(m)}`]));
  const loaded: LoadedPlan = { plan, hasConsent: () => opts.consent ?? true, mealIds };
  const rec = <T,>(fn: string, result: T) => async (...args: unknown[]) => (calls.push({ fn, args }), result);
  const ok = { ok: true as const };
  const store: ActionStore = {
    load: async (id) => (id === plan.id ? loaded : null),
    pauses: async () => [],
    confirm: rec("confirm", ok),
    skipMeal: rec("skipMeal", ok),
    unskipMeal: rec("unskipMeal", ok),
    pause: rec("pause", ok),
    endPause: rec("endPause", ok),
    chooseSwap: rec("chooseSwap", ok),
    setPortion: rec("setPortion", ok),
    recordReview: rec("recordReview", ok),
    offerSwaps: async (meal, options) => (calls.push({ fn: "offerSwaps", args: [meal, options] }), { ok: true, offers: options.map((_, index) => ({ index, offerId: `offer-${index}` })) }),
    ...opts.over,
  };
  const admin = { offerSwaps: opts.offer ?? store.offerSwaps };
  const actions = createPlanActions({ store, admin, engine: engine(), ingredients, now: () => opts.now ?? EARLY });
  return { actions, calls, plan, mealIds };
}

const ready = async () => makePlan(couple(), { medicalFlag: false });

describe("changing a meal while the team's check matters (AC-PLN-22, 23)", () => {
  const at = "2026-12-19T09:00:00.000Z";
  const refusal = async (over: Partial<ReviewPlan>, consent = true) => {
    const { actions, calls, plan } = setup(await makePlan(couple(), { medicalFlag: true, status: "pending_dietitian_review", ...over }), { consent });
    const key = mealKey(plan.meals[0]);
    const swap = await actions.swapOptions(plan.id, key);
    const portion = await actions.setPortion(plan.id, key, plan.meals[0].personIds[0], "larger");
    expect(calls).toEqual([]);
    if (swap.ok || portion.ok) throw new Error("the change was allowed");
    expect(portion.error).toBe(swap.error);
    return planWords(swap.error);
  };
  it("says the team is still checking only while that is true", async () => {
    expect(await refusal({})).toMatch(/still checking/);
    expect(await refusal({ reviews: [{ decision: "approved", at }], lastChangeAt: "2026-12-19T10:00:00.000Z" })).toMatch(/still checking/);
  });
  it("after approval, says to confirm the week first", async () => {
    const words = await refusal({ reviews: [{ decision: "approved", at }], lastChangeAt: "2026-12-19T08:00:00.000Z" });
    expect(words).toMatch(/Confirm your week first/);
    expect(words).not.toMatch(/still checking/);
  });
  it("never says to confirm a week that cannot be confirmed, and gives the real reason", async () => {
    const approved = { reviews: [{ decision: "approved" as const, at }], lastChangeAt: "2026-12-19T08:00:00.000Z" };
    const ids = (await makePlan(couple())).people.map((p) => p.id);
    const healthChangedAt = Object.fromEntries(ids.map((id) => [id, "2099-01-01T00:00:00.000Z"]));
    expect(await refusal({ ...approved, healthChangedAt })).toMatch(/health details changed.*make a new plan/i);
    expect(await refusal({ healthChangedAt })).toMatch(/health details changed.*make a new plan/i);   // a check would not help either
    expect(await refusal(approved, false)).toMatch(/Consent/);
    expect(await refusal({ ...approved, unsafeFlags: ["x"] as unknown as ReviewPlan["unsafeFlags"] })).toBe("This plan cannot be confirmed yet.");
  });
});

describe("confirm (AC-PLN-20, 22)", () => {
  it("a plan that is ready is confirmed with one call", async () => {
    const { actions, calls, plan } = setup(await ready());
    expect(await actions.confirm(plan.id)).toEqual({ ok: true });
    expect(calls).toEqual([{ fn: "confirm", args: [plan.id] }]);
  });

  it("a plan waiting for the team is refused before the database is asked, with the reasons", async () => {
    const { actions, calls, plan } = setup(await makePlan(couple(), { medicalFlag: true, status: "pending_dietitian_review" }));
    const r = await actions.confirm(plan.id);
    expect(r).toMatchObject({ ok: false, error: "cannot_confirm" });
    expect((r as { reasons: string[] }).reasons).toContain("waiting for a check by our team");
    expect(calls).toEqual([]);
  });

  it("a database refusal comes back as its code", async () => {
    const { actions, plan } = setup(await ready(), { over: { confirm: async () => ({ ok: false, error: "health_changed" }) } });
    expect(await actions.confirm(plan.id)).toEqual({ ok: false, error: "health_changed" });
  });

  it("no such plan", async () => {
    const { actions } = setup(await ready());
    expect(await actions.confirm("nope")).toEqual({ ok: false, error: "no_such_plan" });
  });
});

describe("undo a skip (AC-PLN-15)", () => {
  it("asks the database once for a skipped meal, and not at all when the rules refuse", async () => {
    const plan = await ready();
    const key = mealKey(plan.meals[0]);
    const skipped = { ...plan, meals: plan.meals.map((m, i) => (i ? m : { ...m, skip: { reason: "skipped" as const } })) };
    const { actions, calls, mealIds } = setup(skipped);
    expect(await actions.unskip(plan.id, key)).toEqual({ ok: true });
    expect(calls).toEqual([{ fn: "unskipMeal", args: [mealIds[key]] }]);
    expect(await actions.unskip(plan.id, mealKey(plan.meals[1]))).toEqual({ ok: false, error: "not_skipped" });
    expect(await setup(skipped, { now: LATE }).actions.unskip(plan.id, key)).toEqual({ ok: false, error: "after_cutoff" });
    expect(await actions.unskip("nope", key)).toEqual({ ok: false, error: "no_such_plan" });
    expect(calls).toHaveLength(1);
  });
});

describe("skip (AC-PLN-15)", () => {
  it("skips the meal's row before the cut-off", async () => {
    const { actions, calls, plan, mealIds } = setup(await ready());
    const key = mealKey(plan.meals[0]);
    expect(await actions.skip(plan.id, key)).toEqual({ ok: true });
    expect(calls).toEqual([{ fn: "skipMeal", args: [mealIds[key]] }]);
  });

  it("after the cut-off nothing is asked of the database", async () => {
    const { actions, calls, plan } = setup(await ready(), { now: LATE });
    expect(await actions.skip(plan.id, mealKey(plan.meals[0]))).toEqual({ ok: false, error: "after_cutoff" });
    expect(calls).toEqual([]);
  });

  it("a key that matches no meal is refused", async () => {
    const { actions, calls, plan } = setup(await ready());
    expect(await actions.skip(plan.id, "9:lunch:ghost")).toEqual({ ok: false, error: "no_such_meal" });
    expect(calls).toEqual([]);
  });
});

describe("pause (AC-PLN-16)", () => {
  it("checks the dates first, then makes one call for the household", async () => {
    const { actions, calls, plan } = setup(await ready());
    expect(await actions.pause(plan.id, { start: "2026-12-26", end: "2026-12-27" })).toEqual({ ok: true });
    expect(calls).toEqual([{ fn: "pause", args: [plan.householdId, "2026-12-26", "2026-12-27"] }]);
  });

  it("bad dates never reach the database", async () => {
    const { actions, calls, plan } = setup(await ready());
    expect(await actions.pause(plan.id, { start: "2026-12-27", end: "2026-12-26" })).toEqual({ ok: false, error: "end_before_start" });
    expect(await actions.pause(plan.id, { start: "2026-12-01", end: "2026-12-02" })).toEqual({ ok: false, error: "start_in_past" });
    expect(calls).toEqual([]);
  });

  it("ending a pause is one call", async () => {
    const { actions, calls } = setup(await ready());
    expect(await actions.endPause("pa1", "2026-12-26")).toEqual({ ok: true });
    expect(calls).toEqual([{ fn: "endPause", args: ["pa1", "2026-12-26"] }]);
  });
});

describe("swap (AC-PLN-07, 38)", () => {
  it("the server offers safe options and the screen gets offer ids to send back", async () => {
    const { actions, calls, plan, mealIds } = setup(await ready());
    const key = mealKey(plan.meals[0]);
    const r = await actions.swapOptions(plan.id, key);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.options.length).toBeGreaterThan(0);
    expect(r.options.every((o, i) => o.offerId === `offer-${i}` && o.meal.checked)).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].fn).toBe("offerSwaps");
    expect(calls[0].args[0]).toBe(mealIds[key]);
  });

  it("nothing is offered after the cut-off", async () => {
    const { actions, calls, plan } = setup(await ready(), { now: LATE });
    expect(await actions.swapOptions(plan.id, mealKey(plan.meals[0]))).toEqual({ ok: false, error: "too_late_to_swap" });
    expect(calls).toEqual([]);
  });

  it("an offer that cannot be saved is an error, not an empty list", async () => {
    const { actions, plan } = setup(await ready(), { offer: async () => ({ ok: false, error: "save_failed" }) });
    expect(await actions.swapOptions(plan.id, mealKey(plan.meals[0]))).toEqual({ ok: false, error: "save_failed" });
  });

  it("choosing sends only the offer id; the database checks everything again", async () => {
    const { actions, calls } = setup(await ready());
    expect(await actions.chooseSwap("offer-1")).toEqual({ ok: true });
    expect(calls).toEqual([{ fn: "chooseSwap", args: ["offer-1"] }]);
  });
});

describe("portion (AC-PLN-13)", () => {
  it("sends the new portion the rules worked out for that person", async () => {
    const { actions, calls, plan, mealIds } = setup(await ready());
    const meal = plan.meals.find((m) => m.personIds.length === 2)!;
    const key = mealKey(meal);
    const person = meal.personIds[0];
    expect(await actions.setPortion(plan.id, key, person, "larger")).toEqual({ ok: true });
    expect(calls).toHaveLength(1);
    const [row, who, portion] = calls[0].args as [string, string, number];
    expect(row).toBe(mealIds[key]);
    expect(who).toBe(person);
    expect(portion).toBeGreaterThanOrEqual(0.5);
    expect(portion).toBeLessThanOrEqual(2);
  });

  it("someone who does not eat the meal is refused before the database", async () => {
    const { actions, calls, plan } = setup(await ready());
    const meal = plan.meals.find((m) => m.personIds.length === 2)!;
    expect(await actions.setPortion(plan.id, mealKey(meal), "ghost", "larger")).toEqual({ ok: false, error: "not_an_eater" });
    expect(calls).toEqual([]);
  });
});

describe("review (AC-PLN-28)", () => {
  it("a reviewer from the same household is refused before the database", async () => {
    const { actions, calls, plan } = setup(await ready());
    const r = await actions.review(plan.id, { reviewerId: "u1", decision: "approved", at: EARLY.toISOString(), reviewedChangeAt: null }, plan.householdId);
    expect(r).toEqual({ ok: false, error: "own_household" });
    expect(calls).toEqual([]);
  });

  it("an approval names the plan version the reviewer saw", async () => {
    const { actions, calls, plan } = setup(await ready());
    const r = await actions.review(plan.id, { reviewerId: "u1", decision: "approved", at: EARLY.toISOString(), reviewedChangeAt: null }, "other-household");
    expect(r).toEqual({ ok: true });
    expect(calls).toEqual([{ fn: "recordReview", args: [plan.id, { decision: "approved", notes: undefined, seenChangeAt: null }] }]);
  });
});
