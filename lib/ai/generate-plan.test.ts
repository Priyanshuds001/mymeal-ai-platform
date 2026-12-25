import { describe, expect, it } from "vitest";
import { computeNutrition } from "../domain/nutrition";
import { sampleIngredients as db } from "../domain/sample-ingredients";
import { validateMeal } from "../domain/safety";
import { calculateTargets } from "../domain/targets";
import type { AiEngine } from "./engine";
import { household, member, START } from "./fixtures";
import { SLOT_SHARE, generatePlan } from "./generate-plan";
import { toPerson } from "./inputs";
import { RuleBasedEngine } from "./rule-based/engine";
import { addPeanut, memoryPorts, wrapEngine } from "./test-helpers";
import type { HouseholdDraft, MemberDraft, StoredMeal } from "./types";

const rohan = (over: Partial<MemberDraft> = {}) =>
  member({
    id: "rohan",
    name: "Rohan",
    isAccountHolder: false,
    sex: "male",
    ageYears: 34,
    heightCm: 178,
    weightKg: 80,
    targetWeightKg: 75,
    activity: "moderate",
    allergies: [{ allergen: "peanut", severity: "severe" }],
    ...over,
  });

const peanutAllergic = () => household({ members: [member({ allergies: [{ allergen: "peanut", severity: "severe" }] })] });
const couple = (extra: Partial<HouseholdDraft> = {}) => household({ members: [member(), rohan()], ...extra });

async function run(
  h: HouseholdDraft = household(),
  engine: AiEngine = new RuleBasedEngine(),
  o: { maxAttempts?: number; timeoutMs?: number } = {},
  ports = memoryPorts(),
) {
  const result = await generatePlan(h, engine, ports, { ingredients: db, startDate: START, ...o });
  return { result, ports };
}

/** Re-checks a stored meal with the safety core, independently of the generator. */
function recheck(h: HouseholdDraft, m: StoredMeal) {
  const eaters = m.personIds.map((id) => {
    const p = toPerson(h.members.find((x) => x.id === id)!);
    const f = h.fasting?.find((x) => x.memberId === id && x.day === m.day);
    return f ? { ...p, fastingToday: f.type } : p;
  });
  return validateMeal({ lines: m.lines, eaters, ingredients: db });
}

describe("required inputs (AC-AI-01, 02, 03)", () => {
  it("AC-AI-01 makes no engine call and lists what is missing", async () => {
    const engine = wrapEngine(new RuleBasedEngine(), (r) => r);
    const { result, ports } = await run(household({ members: [member({ sex: undefined })] }), engine);
    expect(result.status).toBe("needs_input");
    if (result.status === "needs_input") expect(result.missing).toEqual(["asha.sex"]);
    expect(engine.calls).toHaveLength(0);
    expect(ports.touches()).toBe(0);
  });

  it("AC-AI-02 the plan records the defaults it used", async () => {
    const { result } = await run();
    if (result.status !== "validated") throw new Error(result.status);
    expect(result.plan.defaults).toEqual({ spice: "medium", oil: "low", weeklyBudgetInr: null, equipment: ["gas_stove", "pressure_cooker"] });
  });

  it("AC-AI-03 a member with missing details is not planned; the others are", async () => {
    const { result } = await run(household({ members: [member(), rohan({ sex: undefined })] }));
    if (result.status !== "validated") throw new Error(result.status);
    expect(result.plan.skipped).toEqual([{ memberId: "rohan", name: "Rohan", missing: ["rohan.sex"] }]);
    expect(new Set(result.plan.meals.flatMap((m) => m.personIds))).toEqual(new Set(["asha"]));
  });

  it("AC-AI-30 a baby gets no meals and does not stop the family's week", async () => {
    const { result } = await run(household({ members: [member(), rohan({ ageYears: 1, goal: "maintain", unmappedAllergies: ["something typed"] })] }));
    if (result.status !== "validated") throw new Error(result.status);
    expect(result.plan.skipped).toEqual([{ memberId: "rohan", name: "Rohan", missing: ["rohan.under2"] }]);
    expect(result.plan.meals).toHaveLength(28);
    expect(new Set(result.plan.meals.flatMap((m) => m.personIds))).toEqual(new Set(["asha"]));
  });
});

describe("a week of meals (AC-AI-09, 10, 14, 15)", () => {
  it("AC-AI-09 every wanted slot on every day, and no dish repeats for the person", async () => {
    const { result } = await run();
    if (result.status !== "validated") throw new Error(result.status);
    const meals = result.plan.meals;
    expect(meals).toHaveLength(28);
    for (let day = 0; day < 7; day++)
      for (const slot of ["breakfast", "lunch", "dinner", "snack"])
        expect(meals.filter((m) => m.day === day && m.slot === slot)).toHaveLength(1);
    expect(new Set(meals.map((m) => m.name)).size).toBe(28);
  });

  it("AC-AI-09 only the slots the customer wants are planned", async () => {
    const { result } = await run(household({ mealsWanted: ["lunch", "dinner"] }));
    if (result.status !== "validated") throw new Error(result.status);
    expect(new Set(result.plan.meals.map((m) => m.slot))).toEqual(new Set(["lunch", "dinner"]));
    expect(result.plan.meals).toHaveLength(14);
  });

  it("AC-AI-10 every stored meal passes the safety core again", async () => {
    const h = couple();
    const { result } = await run(h);
    if (result.status !== "validated") throw new Error(result.status);
    for (const m of result.plan.meals) expect(recheck(h, m).ok).toBe(true);
  });

  it("AC-AI-14 shared meals scale to each person's own target and carry a full recipe", async () => {
    const h = couple();
    const { result } = await run(h);
    if (result.status !== "validated") throw new Error(result.status);
    const shared = result.plan.meals.filter((m) => m.personIds.length === 2);
    expect(shared.length).toBeGreaterThan(0);
    const uncapped = shared.filter((m) => [m.portions.asha, m.portions.rohan].every((f) => f > 0.5 && f < 2));
    expect(uncapped.length).toBeGreaterThan(0);
    for (const m of uncapped) expect(m.portions.rohan).toBeGreaterThan(m.portions.asha);
    for (const m of shared) {
      const total = m.portions.asha + m.portions.rohan;
      m.lines.forEach((l, i) => expect(m.totalLines[i].grams).toBeCloseTo(l.grams * total, 5));
      expect(m.method.length).toBeGreaterThan(5);
      expect(["low", "regular"]).toContain(m.oilLevel);
      expect(["mild", "medium", "hot"]).toContain(m.spice);
      expect(m.prepMinutes).toBeGreaterThan(0);
    }
    for (const m of result.plan.meals)
      for (const id of m.personIds) {
        const target = calculateTargets(toPerson(h.members.find((x) => x.id === id)!)).kcal * SLOT_SHARE[m.slot];
        const clamped = m.portions[id] === 0.5 || m.portions[id] === 2;
        if (!clamped) expect(m.nutritionPerPerson[id].kcal / target).toBeCloseTo(1, 1);
      }
  });

  it("AC-AI-15 each day is within 15% of the person's calorie target", async () => {
    const h = couple();
    const { result } = await run(h);
    if (result.status !== "validated") throw new Error(result.status);
    for (const p of h.members)
      for (let day = 0; day < 7; day++) {
        const kcal = result.plan.meals.filter((m) => m.day === day && m.personIds.includes(p.id)).reduce((s, m) => s + m.nutritionPerPerson[p.id].kcal, 0);
        const target = calculateTargets(toPerson(p)).kcal;
        expect(Math.abs(kcal - target) / target).toBeLessThan(0.15);
      }
  });

  it("AC-AI-15 a day that cannot reach its target is reported, not hidden", async () => {
    const engine = wrapEngine(new RuleBasedEngine(), (raw) => ({
      ...raw,
      meals: raw.meals.map((m: any) => (m.slot === "lunch" ? { ...m, name: `Salt ${m.day}`, lines: [{ ingredientId: "rock_salt", grams: 1 }] } : m)),
    }));
    const { result } = await run(household(), engine);
    // AC-SF-05: so little food also waits for a dietitian
    if (result.status !== "pending_dietitian_review") throw new Error(result.status);
    expect(result.plan.reviewReasons).toContain("too little food");
    expect(engine.calls.length).toBeGreaterThan(1);
    expect(engine.calls.length).toBeLessThanOrEqual(3);
    for (let day = 1; day <= 7; day++) expect(result.plan.notes.some((n) => new RegExp(`Day ${day}\\b.*calorie`, "i").test(n))).toBe(true);
  });
});

describe("engine contract (AC-AI-04, 05, 06, 07)", () => {
  it("AC-AI-04 a malformed result counts as a failed attempt and is asked again", async () => {
    const engine = wrapEngine(new RuleBasedEngine(), (raw, _r, call) =>
      call === 1 ? { ...raw, meals: raw.meals.map((m: any) => ({ ...m, lines: m.lines.map((l: any) => ({ ...l, grams: "100" })) })) } : raw,
    );
    const { result } = await run(household(), engine);
    expect(result.status).toBe("validated");
    expect(engine.calls).toHaveLength(2);
  });

  it("AC-AI-04 output that is never well-formed is rejected after the attempts", async () => {
    const engine = wrapEngine(new RuleBasedEngine(), () => "garbage");
    const { result, ports } = await run(household(), engine);
    expect(result.status).toBe("rejected");
    expect(engine.calls).toHaveLength(3);
    expect(ports.items).toHaveLength(1);
  });

  it("AC-AI-05 the plan and every meal record engine and prompt version", async () => {
    const { result } = await run();
    if (result.status !== "validated") throw new Error(result.status);
    const e = new RuleBasedEngine();
    expect(result.plan.engineVersion).toBe(e.engineVersion);
    expect(result.plan.promptVersion).toBe(e.promptVersion);
    for (const m of result.plan.meals) {
      expect(m.engineVersion).toBe(e.engineVersion);
      expect(m.promptVersion).toBe(e.promptVersion);
    }
  });

  it("AC-AI-06 nutrition claimed by the engine is discarded and recomputed", async () => {
    const engine = wrapEngine(new RuleBasedEngine(), (raw) => ({ ...raw, meals: raw.meals.map((m: any) => ({ ...m, nutrition: { kcal: 1, proteinG: 999 } })) }));
    const { result } = await run(household(), engine);
    if (result.status !== "validated") throw new Error(result.status);
    for (const m of result.plan.meals) {
      expect(m).not.toHaveProperty("nutrition");
      const n = m.nutritionPerPerson.asha;
      expect(n.source).toBe("verified");
      expect(n).toEqual(computeNutrition(m.lines, db, m.portions.asha));
    }
  });

  it.each([
    ["seed 0", () => new RuleBasedEngine()],
    ["seed 4", () => new RuleBasedEngine({ seed: 4 })],
  ])("AC-AI-07 the same generator works with another engine (%s)", async (_n, make) => {
    const h = couple();
    const { result } = await run(h, make());
    expect(result.status).toBe("validated");
    if (result.status === "validated") for (const m of result.plan.meals) expect(recheck(h, m).ok).toBe(true);
  });
});

describe("regenerate and escalate (AC-AI-11, 12, 13)", () => {
  const day3dinner = (m: any) => m.day === 3 && m.slot === "dinner";

  it("AC-AI-11 a failed meal is regenerated alone, with the failure passed back", async () => {
    const engine = wrapEngine(new RuleBasedEngine(), (raw, _r, call) => (call === 1 ? addPeanut(raw, day3dinner) : raw));
    const { result } = await run(peanutAllergic(), engine);
    expect(result.status).toBe("validated");
    expect(engine.calls).toHaveLength(2);
    expect(engine.calls[1].slots).toHaveLength(1);
    expect(engine.calls[1].slots[0]).toMatchObject({ day: 3, slot: "dinner" });
    expect(engine.calls[1].slots[0].avoidDishNames.length).toBeGreaterThan(0);
  });

  it("AC-AI-10 an ingredient outside the verified database blocks the dish, is logged, and is regenerated", async () => {
    const moon = (raw: any) => ({
      ...raw,
      meals: raw.meals.map((m: any) => (day3dinner(m) ? { ...m, lines: [...m.lines, { ingredientId: "moon_dust", grams: 5 }] } : m)),
    });
    const engine = wrapEngine(new RuleBasedEngine(), (raw, _r, call) => (call === 1 ? moon(raw) : raw));
    const { result, ports } = await run(household(), engine);
    expect(result.status).toBe("validated");
    expect(ports.entries).toEqual([expect.objectContaining({ rule: "UNKNOWN_INGREDIENT", ingredientId: "moon_dust", day: 3, slot: "dinner" })]);
  });

  it("AC-AI-11 maxAttempts is configurable", async () => {
    const engine = wrapEngine(new RuleBasedEngine(), (raw) => addPeanut(raw, day3dinner));
    const { result } = await run(peanutAllergic(), engine, { maxAttempts: 2 });
    expect(result.status).toBe("rejected");
    expect(engine.calls).toHaveLength(2);
  });

  it("AC-AI-12 after the last attempt the plan is rejected, queued, and nothing partial is kept", async () => {
    const engine = wrapEngine(new RuleBasedEngine(), (raw) => addPeanut(raw, day3dinner));
    const { result, ports } = await run(peanutAllergic(), engine);
    expect(engine.calls).toHaveLength(3);
    expect(result.status).toBe("rejected");
    if (result.status === "rejected") expect(result.customerMessage).toMatch(/being prepared/i);
    expect(ports.plans).toHaveLength(1);
    expect(ports.plans[0]).toMatchObject({ status: "rejected", meals: [] });
    expect(ports.items).toHaveLength(1);
    expect(ports.items[0].failures).toEqual([{ day: 3, slot: "dinner", rules: ["SAF-01"] }]);
  });

  it("AC-AI-13 every block is logged with rule, plan, person and ingredient", async () => {
    const engine = wrapEngine(new RuleBasedEngine(), (raw, _r, call) => (call === 1 ? addPeanut(raw, day3dinner) : raw));
    const { result, ports } = await run(peanutAllergic(), engine);
    if (result.status !== "validated") throw new Error(result.status);
    expect(ports.entries).toHaveLength(1);
    expect(ports.entries[0]).toMatchObject({ planId: result.plan.id, rule: "SAF-01", personId: "asha", ingredientId: "peanut", day: 3, slot: "dinner", outcome: "blocked" });
  });
});

describe("shared meals, packed lunch, fasting (AC-AI-16..20)", () => {
  it("AC-AI-16 people eating together share a dish that passes for all of them", async () => {
    const h = couple();
    const { result } = await run(h);
    if (result.status !== "validated") throw new Error(result.status);
    const shared = result.plan.meals.filter((m) => m.personIds.length === 2);
    expect(shared.length).toBeGreaterThan(10);
    for (const m of shared) expect(recheck(h, m).ok).toBe(true);
  });

  it("AC-AI-17 when a shared dish fails for one person, only that person gets a separate dish", async () => {
    const engine = wrapEngine(new RuleBasedEngine(), (raw, _r, call) => (call === 1 ? addPeanut(raw, (m) => m.day === 0 && m.slot === "breakfast") : raw));
    const h = couple();
    const { result } = await run(h, engine);
    if (result.status !== "validated") throw new Error(result.status);
    const day0 = result.plan.meals.filter((m) => m.day === 0 && m.slot === "breakfast");
    expect(day0).toHaveLength(2);
    const a = day0.find((m) => m.personIds.join() === "asha")!;
    const r = day0.find((m) => m.personIds.join() === "rohan")!;
    expect(a.name).not.toBe(r.name);
    expect(recheck(h, r).ok).toBe(true);
  });

  it("AC-AI-18 a packed lunch is planned for the person who eats away from home", async () => {
    const h = couple({ packedLunchMemberIds: ["asha"] });
    const { result } = await run(h);
    if (result.status !== "validated") throw new Error(result.status);
    const lunches = result.plan.meals.filter((m) => m.slot === "lunch");
    for (const m of lunches) expect(m.packed).toBe(m.personIds.join() === "asha");
    expect(lunches.some((m) => m.personIds.join() === "asha")).toBe(true);
    expect(result.plan.meals.filter((m) => m.slot !== "lunch").every((m) => !m.packed)).toBe(true);
  });

  it.each(["upvas_food", "fruits_milk"] as const)("AC-AI-19 a %s day uses only fasting-allowed food, with every slot filled", async (type) => {
    const h = household({ fasting: [{ memberId: "asha", day: 2, type }] });
    const { result } = await run(h);
    if (result.status !== "validated") throw new Error(result.status);
    const day = result.plan.meals.filter((m) => m.day === 2);
    expect(day).toHaveLength(4);
    for (const m of day) {
      expect(m.lines.length).toBeGreaterThan(0);
      expect(recheck(h, m).ok).toBe(true);
    }
  });

  it("AC-AI-20 a fasting day short of protein carries a note and nudges the nearby days", async () => {
    const h = household({ fasting: [{ memberId: "asha", day: 2, type: "fruits_milk" }] });
    const engine = wrapEngine(new RuleBasedEngine(), (raw) => raw);
    const { result } = await run(h, engine);
    if (result.status !== "validated") throw new Error(result.status);
    expect(result.plan.notes.some((n) => /Day 3\b.*fasting.*protein/i.test(n))).toBe(true);
    const boosted = engine.calls.flatMap((c) => c.slots).filter((s) => s.preferHighProtein);
    expect(boosted.length).toBeGreaterThan(0);
    expect(boosted.every((s) => s.day === 1 || s.day === 3)).toBe(true);
  });
});

describe("dietitian gate (AC-AI-21, 22)", () => {
  it("AC-AI-21 a healthy adult household is validated, never confirmed", async () => {
    const { result } = await run();
    expect(result.status).toBe("validated");
    if (result.status === "validated") {
      expect(result.plan.status).toBe("validated");
      expect(result.plan.reviewReasons).toEqual([]);
      expect(result.monitoring).toEqual({ flagged: false, reasons: [] });
    }
  });

  it.each([
    ["a condition", { conditions: ["type 2 diabetes"] }, "medical condition"],
    ["a child", { ageYears: 10, weightKg: 30, heightCm: 135 }, "child"],
    ["pregnancy", { pregnant: true }, "pregnancy"],
  ])("AC-AI-21/22 %s sends the plan to a dietitian and flags it for monitoring", async (_n, over, reason) => {
    const { result, ports } = await run(household({ members: [member(over as Partial<MemberDraft>)] }));
    expect(result.status).toBe("pending_dietitian_review");
    if (result.status === "pending_dietitian_review") {
      expect(result.plan.reviewReasons).toContain(reason);
      expect(result.monitoring).toEqual({ flagged: true, reasons: expect.arrayContaining([reason]) });
    }
    expect(ports.plans[0].status).toBe("pending_dietitian_review");
  });

  it("AC-AI-22 fasting for someone with a medical flag is called out", async () => {
    const h = household({ members: [member({ conditions: ["hypertension"] })], fasting: [{ memberId: "asha", day: 1, type: "upvas_food" }] });
    const { result } = await run(h);
    if (result.status !== "pending_dietitian_review") throw new Error(result.status);
    expect(result.monitoring.reasons).toContain("fasting with a medical flag");
  });

  it("a plan for someone who fasts on festivals waits for a dietitian, as no dates are known", async () => {
    const { result } = await run(household({ festivalFasters: ["asha"] }));
    if (result.status !== "pending_dietitian_review") throw new Error(result.status);
    expect(result.monitoring.reasons).toContain("festival fast to be placed");
  });
});

describe("resilience (AC-AI-23, 24)", () => {
  const inert = (): AiEngine => new RuleBasedEngine();

  it("AC-AI-23 an engine that throws gives engine_unavailable and touches nothing", async () => {
    const engine: AiEngine = { ...inert(), generatePlan: async () => { throw new Error("down"); } } as AiEngine;
    const { result, ports } = await run(household(), engine);
    expect(result.status).toBe("engine_unavailable");
    expect(ports.touches()).toBe(0);
  });

  it("AC-AI-23 an engine that never answers times out", async () => {
    const engine = { ...inert(), generatePlan: () => new Promise(() => {}) } as AiEngine;
    const { result, ports } = await run(household(), engine, { timeoutMs: 20 });
    expect(result.status).toBe("engine_unavailable");
    expect(ports.touches()).toBe(0);
  });

  it("AC-AI-24 the same request cannot run twice at once, and can run again afterwards", async () => {
    const ports = memoryPorts();
    const slow = wrapEngine(new RuleBasedEngine(), async (raw) => (await new Promise((r) => setTimeout(r, 40)), raw));
    const first = run(household(), slow, {}, ports);
    await new Promise((r) => setTimeout(r, 5));
    const second = await run(household(), slow, {}, ports);
    expect(second.result.status).toBe("already_running");
    expect(slow.calls).toHaveLength(1);
    expect((await first).result.status).toBe("validated");
    expect((await run(household(), new RuleBasedEngine(), {}, ports)).result.status).toBe("validated");
  });

  it("AC-AI-24 the lock is released when generation fails", async () => {
    const ports = memoryPorts();
    const bad: AiEngine = { ...inert(), generatePlan: async () => { throw new Error("down"); } } as AiEngine;
    await run(household(), bad, {}, ports);
    expect((await run(household(), new RuleBasedEngine(), {}, ports)).result.status).toBe("validated");
  });
});
