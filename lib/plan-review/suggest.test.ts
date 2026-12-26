import { describe, expect, it } from "vitest";
import { EARLY, LATE, couple, makePlan } from "./fixtures";
import { buildWeekView } from "./screen-view";
import { createSuggestions, suggestBasis, suggestDay, type Ask } from "./suggest";

const yes = () => true;
const MIN = 60_000;

describe("which meals Home suggests for (AC-PLN-45)", () => {
  it("is the first day that can still change, in words", async () => {
    const plan = await makePlan(couple());
    const early = suggestDay(buildWeekView(plan, { now: EARLY, hasConsent: yes }), "2026-12-20");
    expect(early).toMatchObject({ date: "2026-12-21", when: "tomorrow" });
    // after 6 pm the next day is closed too
    const late = suggestDay(buildWeekView(plan, { now: LATE, hasConsent: yes }), "2026-12-20");
    expect(late).toMatchObject({ date: "2026-12-22", when: "Tuesday" });
    const view = buildWeekView(plan, { now: EARLY, hasConsent: yes });
    expect(early!.meals.map((m) => m.key)).toEqual(view.days[0].meals.map((m) => m.key));
    expect(early!.meals[0]).toMatchObject({ label: "Breakfast", dish: view.days[0].meals[0].name });
  });

  it("never suggests for today, though today's dishes can still be swapped", async () => {
    const plan = await makePlan(couple());
    const open = { ...plan, meals: plan.meals.map((m) => ({ ...m, swapClosesAt: "2026-12-30T00:00:00+00:00" })) };
    expect(suggestDay(buildWeekView(open, { now: new Date("2026-12-21T03:00:00Z"), hasConsent: yes }), "2026-12-21")).toMatchObject({ date: "2026-12-22", when: "tomorrow" });
  });

  it("leaves out skipped meals, and has nothing for a plan that cannot change", async () => {
    const plan = await makePlan(couple());
    const first = plan.meals.filter((m) => m.day === 0);
    const skipped = { ...plan, meals: plan.meals.map((m) => (m === first[0] ? { ...m, skip: { reason: "skipped" as const, at: EARLY.toISOString() } } : m)) } as typeof plan;
    expect(suggestDay(buildWeekView(skipped, { now: EARLY, hasConsent: yes }), "2026-12-20")!.meals).toHaveLength(first.length - 1);
    expect(suggestDay(buildWeekView({ ...plan, status: "pending_dietitian_review" }, { now: EARLY, hasConsent: yes }), "2026-12-20")).toBeNull();
    expect(suggestDay(buildWeekView(plan, { now: EARLY, hasConsent: () => false }), "2026-12-20")).toBeNull();
    expect(suggestDay(null, "2026-12-20")).toBeNull();
  });

  it("says whose meal it is when two people eat different dishes", async () => {
    const view = buildWeekView(await makePlan(couple()), { now: EARLY, hasConsent: yes });
    const lunch = view.days[0].meals.find((m) => m.slot === "lunch")!;
    const split = { ...view, days: [{ ...view.days[0], meals: lunch.eaters.map((e) => ({ ...lunch, key: e.personId, eaters: [e] })) }] };
    expect(suggestDay(split, "2026-12-20")!.meals.map((m) => m.label).sort()).toEqual(["Lunch, Asha", "Lunch, Rohan"]);
  });
});

describe("how long suggestions are used (AC-PLN-46)", () => {
  const setup = () => {
    let t = 0, n = 0, fail = false;
    const ask: Ask = async (key) => { n++; return fail ? { status: "save_failed" } : { status: "ok", options: [{ offerId: `${key}-${n}`, name: "Dal rice", perPerson: [] }] }; };
    return { s: createSuggestions(ask, () => t), calls: () => n, later: (ms: number) => { t += ms; }, failing: (f: boolean) => { fail = f; } };
  };

  it("opening Home again does not ask again, until six hours have passed", async () => {
    const x = setup();
    await Promise.all([x.s.list("b", "k", "p"), x.s.list("b", "k", "p")]);
    x.later(5 * 60 * MIN); await x.s.list("b", "k", "p");
    expect(x.calls()).toBe(1);
    x.later(2 * 60 * MIN); await x.s.list("b", "k", "p");
    expect(x.calls()).toBe(2);
  });

  it("sends the offer on screen while it is valid, and a new one for the same dish after that", async () => {
    const x = setup();
    await x.s.list("b", "k", "p");
    x.later(10 * MIN);
    expect(await x.s.offerFor("b", "k", "p", "Dal rice")).toBe("k-1");
    x.later(10 * MIN);
    expect(await x.s.offerFor("b", "k", "p", "Dal rice")).toBe("k-2");
    expect(await x.s.offerFor("b", "k", "p", "Peanut rice")).toBeNull();
  });

  it("does not keep a failure", async () => {
    const x = setup();
    x.failing(true);
    expect((await x.s.list("b", "k", "p")).status).toBe("save_failed");
    expect(await x.s.offerFor("b", "k", "p", "Dal rice")).toBeNull();
    x.failing(false);
    expect((await x.s.list("b", "k", "p")).status).toBe("ok");
  });

  it("a new allergy or a changed dish makes earlier suggestions unusable", async () => {
    const plan = await makePlan(couple());
    const [first, ...rest] = plan.people;
    expect(suggestBasis({ ...plan, people: [{ ...first, allergies: [{ allergen: "peanut", severity: "severe" as const }] }, ...rest] })).not.toBe(suggestBasis(plan));
    expect(suggestBasis({ ...plan, meals: plan.meals.map((m, i) => (i ? m : { ...m, name: "Other" })) })).not.toBe(suggestBasis(plan));
    expect(suggestBasis({ ...plan })).toBe(suggestBasis(plan));
    const x = setup();
    await x.s.list("before", "k", "p"); await x.s.list("after", "k", "p");
    expect(x.calls()).toBe(2);
  });
});
