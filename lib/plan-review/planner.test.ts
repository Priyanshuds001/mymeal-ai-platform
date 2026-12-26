// Spec 020. No test calls a real model.
import { describe, expect, it, vi } from "vitest";
import { household, member } from "../ai/fixtures";
import { AI_CONSENT_VERSION } from "../ai/model/consent";
import { RuleBasedEngine } from "../ai/rule-based/engine";
import { sampleIngredients } from "../domain/sample-ingredients";
import { createPlanGeneration } from "./generation";
import { plannerFor, type PlannerDeps } from "./planner";

const draft = household({ id: "h-1", cuisines: ["Maharashtrian"], members: [member({ id: "p-1", conditions: ["diabetes"] })] });
const answer = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

function setup(over: { access?: unknown; key?: string; fail?: boolean; unanswered?: boolean } = {}) {
  const inserted: { table: string; rows: Record<string, unknown>[] }[] = [];
  const asked: [string, Record<string, unknown>][] = [];
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => {
    if (over.fail) return new Response("no", { status: 429 });
    return answer({ model: "test-model", usage: { prompt_tokens: 5, completion_tokens: 6 }, choices: [{ finish_reason: "tool_calls", message: { tool_calls: [{ id: "c1", function: { name: "submit_plan", arguments: JSON.stringify({ meals: [], reviewNotes: ["person 1: check carbohydrate"] }) } }] } }] });
  });
  const deps: PlannerDeps = {
    apiKey: "key" in over ? over.key : "test-key",
    fetch,
    ingredients: sampleIngredients,
    fallback: new RuleBasedEngine(),
    user: {
      rpc: async (fn, args) => (asked.push([fn, args]), { data: "access" in over ? over.access : { on: true, consented: ["p-1"] }, error: null }),
      select: async () => ({ data: over.unanswered ? [] : [{ profile_id: "p-1", question_id: "diabetes_type", answer: "type_2" }], error: null }),
    },
    admin: {
      rpc: async (fn, args) => (asked.push([fn, args]), { data: true, error: null }),
      insert: async (table, rows) => (inserted.push({ table, rows }), { data: rows, error: null }),
    },
  };
  return { deps, fetch, inserted, asked };
}

const run = async (deps: PlannerDeps, home = draft) => {
  const saved: Record<string, unknown>[] = [];
  const gen = createPlanGeneration({
    buildDraft: async () => home, findPlan: async () => null,
    savePlan: async (p) => (saved.push(p), { ok: true, planId: "plan-1" }),
    writeLog: async () => true, engine: new RuleBasedEngine(), ingredients: sampleIngredients,
    now: () => new Date("2026-12-19T10:00:00Z"),
    plannerFor: (id, d) => plannerFor(deps, id, d),
  });
  return { result: await gen.run("h-1"), saved };
};

describe("AC-MOD-18 a healthy adult's plan", () => {
  const healthy = household({ id: "h-1", cuisines: ["Maharashtrian"], members: [member({ id: "p-1" })] });
  const poha = {
    day: 1, slot: "breakfast", personIds: ["person 1"], name: "Vegetable poha", method: "Rinse the poha and cook with onion.",
    oilLevel: "low", spice: "medium", prepMinutes: 20, packed: false,
    lines: [{ ingredientId: "poha", grams: 60 }, { ingredientId: "onion", grams: 30 }, { ingredientId: "moong_dal", grams: 30 }],
  };
  /** The model plans one breakfast, then the provider refuses, so the rule-based engine fills the rest of the week. */
  const oneDish = () => {
    let n = 0;
    return vi.fn(async () =>
      n++ ? new Response("no", { status: 429 })
      : answer({ model: "test-model", usage: {}, choices: [{ finish_reason: "tool_calls", message: { tool_calls: [{ id: "c1", function: { name: "submit_plan", arguments: JSON.stringify({ meals: [poha], reviewNotes: ["person 1: light breakfast"] }) } }] } }] }));
  };

  it("waits for approval when even one dish is from the AI, and staff see why", async () => {
    const { deps, inserted } = setup();
    const { result, saved } = await run({ ...deps, fetch: oneDish() }, healthy);
    const engines = (saved[0].meals as { engine_version: string }[]).map((m) => m.engine_version);
    expect(engines.filter((e) => e === "test-model")).toHaveLength(1);
    expect(engines.filter((e) => e.startsWith("rule-based")).length).toBeGreaterThan(20);
    expect(result).toMatchObject({ status: "saved", planStatus: "pending_dietitian_review" });
    expect(saved[0]).toMatchObject({ status: "pending_dietitian_review", medical_flag: true, reasons: ["planned by AI"] });
    expect(inserted.some((i) => i.table === "plan_ai_notes")).toBe(true);
  });

  it.each([
    ["the switch is off", { access: { on: false, consented: ["p-1"] } }],
    ["the AI fails", { fail: true }],
  ])("goes straight to the customer when %s, because the rule-based engine made every dish", async (_why, over) => {
    const { deps } = setup(over);
    const { result, saved } = await run(deps, healthy);
    expect(result).toMatchObject({ status: "saved", planStatus: "validated" });
    expect(saved[0]).toMatchObject({ medical_flag: false, reasons: [] });
  });
});

describe("choosing the planner", () => {
  it.each([
    ["no key", { key: undefined }],
    ["the switch is off", { access: { on: false, consented: ["p-1"] } }],
    ["nobody agreed", { access: { on: true, consented: [] } }],
    ["the access check fails", { access: null }],
  ])("AC-MOD-04, 12, 15 sends nothing when %s", async (_why, over) => {
    const { deps, fetch } = setup(over);
    const { result } = await run(deps);
    expect(result).toMatchObject({ status: "saved" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("AC-DIE-06, 07 makes no plan until a required question is answered", async () => {
    const { deps, fetch } = setup({ unanswered: true });
    const { result, saved } = await run(deps);
    expect(result).toEqual({ status: "needs_answers", questions: [{ personId: "p-1", questionId: "diabetes_type" }] });
    expect(saved).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("checks consent against the current wording", async () => {
    const { deps, asked } = setup();
    await run(deps);
    expect(asked[0]).toEqual(["model_access", { p_household: "h-1", p_version: AI_CONSENT_VERSION }]);
  });

  it("AC-MOD-10, 13 counts the call, records its use and keeps the notes with the saved plan", async () => {
    const { deps, asked, inserted } = setup();
    // the model returns no dishes, so the standard planner makes the week (MYAI-069) and the reviewer still gets the note
    const { result, saved } = await run(deps);
    expect(result).toMatchObject({ status: "saved", planStatus: "pending_dietitian_review" });
    expect((saved[0].meals as unknown[]).length).toBeGreaterThan(0);
    expect(asked.map((a) => a[0])).toContain("take_model_call");
    expect(inserted.find((i) => i.table === "model_usage")!.rows[0]).toMatchObject({ household_id: "h-1", model: "test-model", input_tokens: 5, output_tokens: 6, outcome: "ok" });
    expect(JSON.stringify(inserted.find((i) => i.table === "plan_ai_notes")!.rows)).toContain("check carbohydrate");
  });

  it("AC-MOD-10 writes the notes against a flagged plan that was saved", async () => {
    const { deps, inserted } = setup();
    const gen = createPlanGeneration({
      buildDraft: async () => draft, findPlan: async () => null, savePlan: async () => ({ ok: true, planId: "plan-1" }),
      writeLog: async () => true, engine: new RuleBasedEngine(), ingredients: sampleIngredients,
      plannerFor: async () => ({ engine: new RuleBasedEngine(), reviewNotes: ["x".repeat(1200)], saveNotes: (await plannerFor(deps, "h-1", draft))!.saveNotes }),
    });
    await gen.run("h-1");
    const notes = inserted.find((i) => i.table === "plan_ai_notes")!.rows;
    expect(notes).toEqual([{ plan_id: "plan-1", note: "x".repeat(1000) }]);
  });

  it("AC-MOD-12 falls back after a provider error and does not ask again", async () => {
    const { deps, fetch, inserted } = setup({ fail: true });
    const { result, saved } = await run(deps);
    expect(result).toMatchObject({ status: "saved", planStatus: "pending_dietitian_review" });
    expect(saved[0].engine_version).toBe(new RuleBasedEngine().engineVersion);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(inserted.find((i) => i.table === "model_usage")!.rows[0]).toMatchObject({ outcome: "error" });
  });
});
