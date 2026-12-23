import { describe, expect, it } from "vitest";
import { START, couple, ingredients, makePlan } from "./fixtures";
import { mealKey } from "./plan";
import { isHeld, judgeHeld, recheckHeld, type RecheckDeps } from "./recheck";
import type { ReviewPlan } from "./types";

// Spec 029: a change to health answers holds checked meals; the server releases those that are still safe.
const BEFORE = "2026-12-19T10:00:00Z";
const CHANGED = "2026-12-20T10:00:00Z";
const yes = () => true;

/** A confirmed week checked before both people's answers changed, with the flag the save puts on it. */
async function held(over: Partial<ReviewPlan> = {}): Promise<ReviewPlan> {
  const plan = await makePlan(couple());
  return {
    ...plan,
    status: "confirmed",
    meals: plan.meals.map((m) => ({ ...m, checked: true, checkedAt: BEFORE })),
    unsafeFlags: ["open safety flag"],
    healthChangedAt: Object.fromEntries(plan.people.map((p) => [p.id, CHANGED])),
    ...over,
  };
}
const judge = (plan: ReviewPlan, hasConsent: (id: string) => boolean = yes) => judgeHeld(plan, { ingredients, hasConsent, today: START });

describe("which meals are held", () => {
  it("is a flagged week's meal checked before an eater changed", async () => {
    const plan = await held();
    expect(isHeld(plan, plan.meals[0])).toBe(true);
    expect(isHeld({ ...plan, unsafeFlags: [] }, plan.meals[0])).toBe(false);
    expect(isHeld(plan, { ...plan.meals[0], checkedAt: "2026-12-21T10:00:00Z" })).toBe(false);
    expect(isHeld(plan, { ...plan.meals[0], checked: false, checkedAt: undefined })).toBe(true);
  });
});

describe("re-checking held meals", () => {
  it("releases every meal when the change affects no dish (AC-RCK-02)", async () => {
    const plan = await held();
    const r = judge(plan);
    expect(r.release).toHaveLength(plan.meals.length);
    expect(r.refuse).toEqual([]);
  });

  it("keeps the meals a new allergy rules out, and releases the rest (AC-RCK-03)", async () => {
    const plan = await held();
    const used = plan.meals[0].lines[0].ingredientId;
    const people = plan.people.map((p, i) => (i === 0 ? { ...p, allergies: [{ allergen: `ingredient:${used}`, severity: "severe" as const }] } : p));
    const changed = { ...plan, people };
    const r = judge(changed);
    const unsafe = plan.meals.filter((m) => m.personIds.includes(people[0].id) && m.lines.some((l) => l.ingredientId === used));
    expect(r.refuse.length).toBe(unsafe.length);
    expect(r.refuse[0].rule).toBe("SAF-01");
    expect(r.release.length).toBe(plan.meals.length - unsafe.length);
  });

  it("releases nothing when the change needs a dietitian the week was not approved with (AC-RCK-04)", async () => {
    const plan = await held();
    const people = plan.people.map((p, i) => (i === 0 ? { ...p, conditions: ["diabetes"] } : p));
    expect(judge({ ...plan, people }).release).toEqual([]);
    expect(judge(await held({ status: "pending_dietitian_review" })).release).toEqual([]);
  });

  it("keeps a meal whose eater has no consent (AC-RCK-04)", async () => {
    const plan = await held();
    const r = judge(plan, () => false);
    expect(r.release).toEqual([]);
    expect(r.refuse[0].rule).toBe("CONSENT");
  });

  it("leaves past and skipped meals alone (AC-RCK-01)", async () => {
    const plan = await held();
    const meals = plan.meals.map((m, i) => (i === 0 ? { ...m, skip: { reason: "skipped" as const } } : m));
    const r = judgeHeld({ ...plan, meals }, { ingredients, hasConsent: yes, today: "2026-12-22" });
    expect(r.release.length).toBeLessThan(plan.meals.length - 1);
  });
});

describe("running the re-check", () => {
  async function deps(over: Partial<RecheckDeps> = {}) {
    const plan = await held();
    const mealIds = Object.fromEntries(plan.meals.map((m, i) => [mealKey(m), `meal-${i}`]));
    const released: string[][] = [];
    const base: RecheckDeps = {
      ingredients,
      today: () => START,
      stamp: async () => "s1",
      flaggedPlans: async () => [plan.id],
      load: async () => ({ plan, hasConsent: yes, mealIds }),
      closedMeals: async () => new Set(["meal-0"]),
      release: async (_h, _s, _p, ids) => { released.push(ids); return ids.length; },
      log: async () => {},
    };
    return { plan, released, deps: { ...base, ...over } };
  }

  it("releases the safe meals that are not already served or skipped", async () => {
    const d = await deps();
    expect(await recheckHeld("h", d.deps)).toEqual({ released: d.plan.meals.length - 1, held: 0 });
    expect(d.released[0]).not.toContain("meal-0");
  });

  it("checks once more when the answers changed meanwhile, and releases nothing if they keep changing (AC-RCK-05)", async () => {
    let calls = 0;
    const d = await deps({ release: async () => { calls++; return "stale"; } });
    expect(await recheckHeld("h", d.deps)).toEqual({ released: 0, held: 0 });
    expect(calls).toBe(2);
  });
});
