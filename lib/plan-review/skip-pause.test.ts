import { describe, expect, it } from "vitest";
import { cutoffInstant, isBeforeCutoff, mealDate } from "./cutoff";
import { EARLY, LATE, couple, makePlan } from "./fixtures";
import { mealKey } from "./plan";
import { applyPause, endPause, skipMeal, unskipMeal, validatePause } from "./skip-pause";

describe("cut-off (AC-PLN-14)", () => {
  it("is 6 pm India time the evening before", () => {
    expect(cutoffInstant("2026-12-21").toISOString()).toBe("2026-12-20T12:30:00.000Z");
  });
  it("allows changes just before and refuses just after", () => {
    expect(isBeforeCutoff("2026-12-21", new Date("2026-12-20T12:29:59Z"))).toBe(true);
    expect(isBeforeCutoff("2026-12-21", new Date("2026-12-20T12:30:00Z"))).toBe(false);
  });
  it("maps a plan day to a date", () => {
    expect(mealDate("2026-12-21", 0)).toBe("2026-12-21");
    expect(mealDate("2026-12-21", 7)).toBe("2026-12-28");
  });
});

describe("skip a meal (AC-PLN-15, 19)", () => {
  it("marks the meal skipped, tells the cook, and leaves other meals alone", async () => {
    const plan = await makePlan(couple());
    const m = plan.meals[0];
    const r = skipMeal(plan, mealKey(m), EARLY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.meals.find((x) => mealKey(x) === mealKey(m))?.skip?.reason).toBe("skipped");
    expect(r.plan.meals.filter((x) => x.skip).length).toBe(1);
    expect(r.notifyCook).toBe(true);
  });
  it("refuses after the cut-off, for an unknown meal and for a meal already skipped", async () => {
    const plan = await makePlan();
    const key = mealKey(plan.meals[0]);
    expect(skipMeal(plan, key, LATE)).toMatchObject({ ok: false, error: "after_cutoff" });
    expect(skipMeal(plan, "9:lunch:nobody", EARLY)).toMatchObject({ ok: false, error: "no_such_meal" });
    const once = skipMeal(plan, key, EARLY);
    if (!once.ok) throw new Error("setup");
    expect(skipMeal(once.plan, key, EARLY)).toMatchObject({ ok: false, error: "already_skipped" });
  });
  it("does not change the input plan and does not make a flagged plan stale (AC-PLN-23)", async () => {
    const plan = await makePlan(couple(), { lastChangeAt: "2026-12-18T00:00:00Z" });
    const r = skipMeal(plan, mealKey(plan.meals[0]), EARLY);
    if (!r.ok) throw new Error("setup");
    expect(plan.meals.some((m) => m.skip)).toBe(false);
    expect(r.plan.lastChangeAt).toBe("2026-12-18T00:00:00Z");
  });
});

describe("undo a skip (AC-PLN-15)", () => {
  const yes = () => true;
  const skipped = async () => {
    const plan = await makePlan(couple());
    const key = mealKey(plan.meals[0]);
    const r = skipMeal(plan, key, EARLY);
    if (!r.ok) throw new Error("setup");
    return { before: plan, plan: r.plan, key };
  };
  it("gives back exactly the plan there was", async () => {
    const { before, plan, key } = await skipped();
    expect(unskipMeal(plan, key, EARLY, yes)).toEqual({ ok: true, plan: before, notifyCook: true });
  });
  it("refuses after the cut-off, a meal that is not skipped, a paused one, an unknown one and a closed plan", async () => {
    const { before, plan, key } = await skipped();
    expect(unskipMeal(plan, key, LATE, yes)).toEqual({ ok: false, error: "after_cutoff" });
    expect(unskipMeal(before, key, EARLY, yes)).toEqual({ ok: false, error: "not_skipped" });
    const paused = skipMeal(before, key, EARLY, "paused");
    if (!paused.ok) throw new Error("setup");
    expect(unskipMeal(paused.plan, key, EARLY, yes)).toEqual({ ok: false, error: "not_skipped" });
    expect(unskipMeal(plan, "9:lunch:nobody", EARLY, yes)).toEqual({ ok: false, error: "no_such_meal" });
    expect(unskipMeal({ ...plan, status: "rejected" }, key, EARLY, yes)).toEqual({ ok: false, error: "plan_closed" });
  });
  it("refuses when consent was withdrawn or health data changed while it was skipped", async () => {
    const { plan, key } = await skipped();
    expect(unskipMeal(plan, key, EARLY, () => false)).toEqual({ ok: false, error: "needs_check" });
    const who = plan.meals[0].personIds[0];
    expect(unskipMeal({ ...plan, healthChangedAt: { [who]: "2099-01-01T00:00:00Z" } }, key, EARLY, yes)).toEqual({ ok: false, error: "needs_check" });
  });
});

describe("pause (AC-PLN-16..18)", () => {
  const today = "2026-12-19";
  it("accepts a valid range", () => {
    expect(validatePause({ start: "2026-12-22", end: "2026-12-24", today, existing: [] })).toEqual({ ok: true });
  });
  it.each([
    [{ start: "2026-12-24", end: "2026-12-22" }, "end_before_start"],
    [{ start: "2026-12-18", end: "2026-12-20" }, "start_in_past"],
    [{ start: "2026-12-22", end: "2027-02-01" }, "too_long"],
    [{ start: "2026-02-30", end: "2026-03-02" }, "bad_date"],
  ])("refuses %j", (range, error) => {
    expect(validatePause({ ...range, today, existing: [] })).toEqual({ ok: false, error });
  });
  it("allows exactly 30 days and refuses 31", () => {
    expect(validatePause({ start: "2026-12-20", end: "2027-01-18", today, existing: [] }).ok).toBe(true);
    expect(validatePause({ start: "2026-12-20", end: "2027-01-19", today, existing: [] })).toEqual({ ok: false, error: "too_long" });
  });
  it("refuses an overlapping pause but allows one that touches nothing", () => {
    const existing = [{ id: "p1", start: "2026-12-22", end: "2026-12-24" }];
    expect(validatePause({ start: "2026-12-24", end: "2026-12-26", today, existing })).toEqual({ ok: false, error: "overlaps" });
    expect(validatePause({ start: "2026-12-25", end: "2026-12-26", today, existing }).ok).toBe(true);
  });
  it("skips every meal in range before the cut-off, once, and tells the cook once", async () => {
    const plan = await makePlan(couple());
    const r = applyPause(plan, { id: "p1", start: "2026-12-22", end: "2026-12-23" }, EARLY);
    const inRange = r.plan.meals.filter((m) => ["2026-12-22", "2026-12-23"].includes(mealDate(plan.startDate, m.day)));
    expect(inRange.length).toBeGreaterThan(0);
    expect(inRange.every((m) => m.skip?.reason === "paused")).toBe(true);
    expect(r.plan.meals.filter((m) => m.skip).length).toBe(inRange.length);
    expect(r.skippedCount).toBe(inRange.length);
    expect(r.notifyCook).toBe(true);
  });
  it("leaves meals past the cut-off alone and does not notify for an empty pause", async () => {
    const plan = await makePlan();
    const r = applyPause(plan, { id: "p1", start: "2026-12-21", end: "2026-12-21" }, LATE);
    expect(r.skippedCount).toBe(0);
    expect(r.notifyCook).toBe(false);
  });
  it("shortening or cancelling brings back only paused meals before the cut-off that are still safe", async () => {
    const plan = await makePlan(couple());
    const paused = applyPause(plan, { id: "p1", start: "2026-12-22", end: "2026-12-24" }, EARLY).plan;
    const ownMeal = paused.meals.find((m) => m.day === 6)!;
    const own = skipMeal(paused, mealKey(ownMeal), EARLY);
    if (!own.ok) throw new Error("setup");
    const shortened = endPause(own.plan, { id: "p1", start: "2026-12-22", end: "2026-12-24" }, "2026-12-22", EARLY, () => true);
    const day = (d: number) => shortened.plan.meals.filter((m) => m.day === d);
    expect(day(1).every((m) => m.skip?.reason === "paused")).toBe(true);
    expect(day(2).every((m) => !m.skip)).toBe(true);
    expect(day(3).every((m) => !m.skip)).toBe(true);
    expect(day(6).filter((m) => m.skip).map((m) => mealKey(m))).toEqual([mealKey(ownMeal)]);
    expect(day(6).find((m) => m.skip)?.skip?.reason).toBe("skipped");
    const cancelled = endPause(paused, { id: "p1", start: "2026-12-22", end: "2026-12-24" }, null, new Date("2026-12-22T13:00:00Z"), () => true);
    expect(cancelled.plan.meals.filter((m) => m.day === 1 || m.day === 2).every((m) => m.skip?.reason === "paused")).toBe(true);
    expect(cancelled.plan.meals.filter((m) => m.day === 3).every((m) => !m.skip)).toBe(true);
  });
  it("does not bring a meal back if someone's health data changed after it was checked (review: allergy added during a pause)", async () => {
    const plan = await makePlan(couple());
    const pause = { id: "p1", start: "2026-12-22", end: "2026-12-22" };
    const paused = applyPause(plan, pause, EARLY).plan;
    const checked = { ...paused, meals: paused.meals.map((m) => ({ ...m, checkedAt: "2026-12-19T09:00:00.000Z" })) };
    const fresh = endPause({ ...checked, healthChangedAt: { asha: "2026-12-19T08:00:00.000Z" } }, pause, null, EARLY, () => true);
    expect(fresh.plan.meals.filter((m) => m.day === 1).every((m) => !m.skip)).toBe(true);
    const changed = endPause({ ...checked, healthChangedAt: { asha: "2026-12-19T09:30:00.000Z" } }, pause, null, EARLY, () => true);
    const day1 = changed.plan.meals.filter((m) => m.day === 1);
    expect(day1.filter((m) => m.personIds.includes("asha")).every((m) => m.skip?.reason === "paused")).toBe(true);
    expect(day1.filter((m) => !m.personIds.includes("asha")).every((m) => !m.skip)).toBe(true);
  });
  it("does not revive meals of a rejected plan, and tells the cook about meals that return on a confirmed plan", async () => {
    const plan = await makePlan(couple());
    const pause = { id: "p1", start: "2026-12-22", end: "2026-12-22" };
    const paused = applyPause(plan, pause, EARLY).plan;
    expect(endPause({ ...paused, status: "rejected" }, pause, null, EARLY, () => true).resumedCount).toBe(0);
    const back = endPause({ ...paused, status: "confirmed" }, pause, null, EARLY, () => true);
    expect(back.resumedCount).toBeGreaterThan(0);
    expect(back.plan.meals.filter((m) => m.day === 1).every((m) => m.changedAfterConfirm === true)).toBe(true);
  });
  it("does not bring back a meal for someone who is no longer eligible (consent withdrawn)", async () => {
    const plan = await makePlan(couple());
    const paused = applyPause(plan, { id: "p1", start: "2026-12-22", end: "2026-12-22" }, EARLY).plan;
    const r = endPause(paused, { id: "p1", start: "2026-12-22", end: "2026-12-22" }, null, EARLY, (id) => id !== "rohan");
    const day1 = r.plan.meals.filter((m) => m.day === 1);
    expect(day1.filter((m) => m.personIds.includes("rohan")).every((m) => m.skip)).toBe(true);
    expect(day1.filter((m) => !m.personIds.includes("rohan")).every((m) => !m.skip)).toBe(true);
  });
});
