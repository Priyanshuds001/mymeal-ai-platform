import { describe, expect, it } from "vitest";
import { sampleIngredients } from "../domain/sample-ingredients";
import { createSupabasePlanStore, type PlanDb } from "./supabase-port";

type Row = Record<string, unknown>;
type Call = { kind: "rpc" | "select" | "insert"; name: string; args?: unknown; where?: unknown };

const PLAN = "p1";
const ASHA = "11111111-1111-1111-1111-111111111111";

const tables: Record<string, Row[]> = {
  meal_plans: [{
    id: PLAN, household_id: "h1", start_date: "2026-12-21", status: "validated", medical_flag: false, last_change_at: null, confirmed_at: null,
    confirmed_by: null, open_unsafe_flags: 0, engine_version: "e", prompt_version: "p",
    defaults: { spice: "medium", oil: "low", weeklyBudgetInr: null, equipment: [] }, skipped_members: [], reasons: [], fasting: [],
  }],
  meals: [{ id: "m1", plan_id: PLAN, recipe_id: "r1", slot_date: "2026-12-21", slot: "breakfast", status: "scheduled", skip_reason: null, checked_at: "2026-12-19T10:00:00.000Z", changed_after_confirm: false, engine_version: "e", prompt_version: "p" }],
  recipes: [{ id: "r1", name: "Poha", method: "Steam", prep_minutes: 20, oil_level: "low", spice: "mild", packed: false }],
  recipe_ingredients: [{ recipe_id: "r1", ingredient_id: "poha", grams: 60 }],
  meal_eaters: [{ meal_id: "m1", profile_id: ASHA, portion: 1 }],
  health_profiles: [{ id: ASHA, name: "Asha", sex: "female", birth_date: "1996-05-10", height_cm: 165, weight_kg: 65, target_weight_kg: 60, goal: "lose", pace_kg_per_week: 0.25, activity: "light", diet: "vegetarian", conditions: [], unmapped_conditions: [], pregnant: false, breastfeeding: false, health_changed_at: null }],
  allergies: [],
  dietitian_reviews: [],
  consent_records: [
    { profile_id: ASHA, action: "given", seq: 1 },
    { profile_id: ASHA, action: "withdrawn", seq: 2 },
    { profile_id: ASHA, action: "given", seq: 3 },
  ],
  service_pauses: [
    { id: "pa1", household_id: "h1", start_date: "2026-12-25", end_date: "2026-12-27", cancelled_at: null },
    { id: "pa2", household_id: "h1", start_date: "2026-12-28", end_date: "2026-12-29", cancelled_at: "2026-12-20T00:00:00Z" },
  ],
};

function fake(opts: { rpcError?: string; insertError?: string; throws?: boolean; selectError?: boolean; rpcData?: unknown } = {}) {
  const calls: Call[] = [];
  let n = 0;
  const db: PlanDb = {
    async rpc(fn, args) {
      calls.push({ kind: "rpc", name: fn, args });
      if (opts.throws) throw new Error("network down");
      return opts.rpcError ? { data: null, error: { message: opts.rpcError } } : { data: opts.rpcData ?? true, error: null };
    },
    async select(table, where = {}) {
      calls.push({ kind: "select", name: table, where });
      if (opts.selectError) return { data: null, error: { message: "permission denied for table secret_thing" } };
      const rows = (tables[table] ?? []).filter((r) =>
        Object.entries(where).every(([k, v]) => (Array.isArray(v) ? v.includes(r[k] as string) : r[k] === v)),
      );
      return { data: rows, error: null };
    },
    async insert(table, rows) {
      calls.push({ kind: "insert", name: table, args: rows });
      if (opts.insertError) return { data: null, error: { message: opts.insertError } };
      return { data: rows.map((r) => ({ ...r, id: `${table}-${++n}` })), error: null };
    },
  };
  return { db, calls };
}

const store = (db: PlanDb) => createSupabasePlanStore({ db, ingredients: sampleIngredients, actorId: "actor-1" });
const rpcs = (calls: Call[]) => calls.filter((c) => c.kind === "rpc");

describe("the result of our team's check (AC-PLN-22)", () => {
  const checked = { decision: "approved", created_at: "2026-12-20T10:00:00+00:00", reviewed_change_at: null };
  it("comes from the function a customer may call, not from the table only staff may read", async () => {
    const { db, calls } = fake({ rpcData: [checked] });
    const loaded = await store(db).load(PLAN);
    expect(loaded?.plan.reviews).toEqual([{ decision: "approved", at: checked.created_at, reviewedChangeAt: null }]);
    expect(rpcs(calls)).toEqual([{ kind: "rpc", name: "plan_check_result", args: { p_plan: PLAN } }, { kind: "rpc", name: "plan_swap_times", args: { p_plan: "p1" } }]);
    expect(calls.some((c) => c.name === "dietitian_reviews")).toBe(false);
  });
  it("is an outage, not a missing check, when it cannot be read", async () => {
    await expect(store(fake({ rpcError: "boom" }).db).load(PLAN)).rejects.toThrow("plan_unavailable");
  });
});

describe("one database call per action (AC-PLN-36)", () => {
  const cases: [string, (s: ReturnType<typeof store>) => Promise<unknown>, string, unknown][] = [
    ["confirm", (s) => s.confirm("p1"), "confirm_plan", { p_plan: "p1" }],
    ["skip", (s) => s.skipMeal("m1"), "skip_meal", { p_meal: "m1" }],
    ["undo a skip", (s) => s.unskipMeal("m1"), "unskip_meal", { p_meal: "m1" }],
    ["pause", (s) => s.pause("h1", "2026-12-25", "2026-12-27"), "pause_service", { p_household: "h1", p_start: "2026-12-25", p_end: "2026-12-27" }],
    ["end pause", (s) => s.endPause("pa1", "2026-12-26"), "end_pause", { p_pause: "pa1", p_new_end: "2026-12-26" }],
    ["cancel pause", (s) => s.endPause("pa1", null), "end_pause", { p_pause: "pa1", p_new_end: null }],
    ["choose swap", (s) => s.chooseSwap("o1"), "choose_swap", { p_offer: "o1" }],
    ["set portion", (s) => s.setPortion("m1", ASHA, 1.5), "set_portion", { p_meal: "m1", p_profile: ASHA, p_portion: 1.5 }],
  ];
  it.each(cases)("%s makes exactly one call, with the right arguments", async (_n, run, fn, args) => {
    const { db, calls } = fake();
    const r = (await run(store(db))) as { ok: boolean };
    expect(r.ok).toBe(true);
    expect(calls).toHaveLength(1);
    expect(rpcs(calls)[0]).toMatchObject({ name: fn, args });
  });

  it.each(cases)("%s: a refusal comes back as an error code and nothing else is called", async (_n, run) => {
    const { db, calls } = fake({ rpcError: "after the cut-off for this meal" });
    const r = (await run(store(db))) as { ok: boolean; error?: string };
    expect(r).toEqual({ ok: false, error: _n === "choose swap" ? "too_late_to_swap" : "after_cutoff" });
    expect(calls).toHaveLength(1);
  });

  it.each(cases)("%s: a crash becomes save_failed, never an exception", async (_n, run) => {
    const { db } = fake({ throws: true });
    expect(await run(store(db))).toEqual({ ok: false, error: "save_failed" });
  });

  it("an unknown database message never reaches the caller", async () => {
    const { db } = fake({ rpcError: "relation mymeal.meals is broken for asha@example.com" });
    const r = await store(db).confirm("p1");
    expect(r).toEqual({ ok: false, error: "save_failed" });
    expect(JSON.stringify(r)).not.toContain("asha");
  });
});

describe("recording a review", () => {
  it("writes one row with the plan version the reviewer saw and the actor", async () => {
    const { db, calls } = fake();
    const r = await store(db).recordReview("p1", { decision: "approved", notes: undefined, seenChangeAt: "2026-12-20T08:00:00.000Z" });
    expect(r.ok).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ kind: "insert", name: "dietitian_reviews" });
    expect((calls[0].args as Row[])[0]).toEqual({ plan_id: "p1", reviewer_id: "actor-1", decision: "approved", notes: null, reviewed_change_at: "2026-12-20T08:00:00.000Z" });
  });

  it("maps a refusal from the database triggers", async () => {
    const { db } = fake({ insertError: "a note is needed unless the plan is approved" });
    expect(await store(db).recordReview("p1", { decision: "rejected", seenChangeAt: null })).toEqual({ ok: false, error: "cannot_confirm" });
  });
});

describe("loading a plan (AC-PLN-39)", () => {
  it("returns null when there is no such plan", async () => {
    const { db } = fake();
    expect(await store(db).load("nope")).toBeNull();
  });

  it("reads when each meal can last be swapped, and does without it on an older database (AC-PLN-51)", async () => {
    const at = "2026-12-21T02:30:00+00:00";
    expect((await store(fake({ rpcData: [{ meal_id: "m1", closes_at: at }] }).db).load("p1"))?.plan.meals[0].swapClosesAt).toBe(at);
    expect((await store(fake().db).load("p1"))?.plan.meals[0].swapClosesAt).toBeUndefined();
  });

  it("builds the plan from the rows and reads only what belongs to it", async () => {
    const { db, calls } = fake();
    const out = await store(db).load("p1");
    expect(out?.plan.meals[0].name).toBe("Poha");
    expect(out?.plan.people.map((p) => p.name)).toEqual(["Asha"]);
    const sel = (t: string) => calls.find((c) => c.kind === "select" && c.name === t);
    expect(sel("meal_plans")?.where).toEqual({ id: "p1" });
    expect(sel("meals")?.where).toEqual({ plan_id: "p1" });
    expect(sel("meal_eaters")?.where).toEqual({ meal_id: ["m1"] });
    expect(sel("health_profiles")?.where).toEqual({ id: [ASHA] });
  });

  it("the newest consent record decides", async () => {
    const { db } = fake();
    const out = await store(db).load("p1");
    expect(out?.hasConsent(ASHA)).toBe(true);
  });

  it("a plan that cannot be read is not shown, and no database text leaks", async () => {
    const bad = structuredClone(tables.health_profiles);
    tables.health_profiles = [{ ...(bad[0] as Row), height_cm: null }];
    try {
      const { db } = fake();
      await expect(store(db).load("p1")).resolves.toBeNull();
    } finally {
      tables.health_profiles = bad;
    }
  });

  it("lists pauses without the cancelled ones", async () => {
    const { db } = fake();
    expect(await store(db).pauses("h1")).toEqual([{ id: "pa1", start: "2026-12-25", end: "2026-12-27" }]);
  });
});

describe("a database failure is not a missing plan", () => {
  it("load throws when the database cannot be read, and the message names no table", async () => {
    const { db } = fake({ selectError: true });
    await expect(store(db).load("p1")).rejects.toThrow(/plan_unavailable/);
    await expect(store(db).load("p1")).rejects.not.toThrow(/secret_thing/);
  });
});

describe("offering swaps (AC-PLN-38)", () => {
  const option = {
    meal: {
      day: 0, slot: "breakfast" as const, personIds: [ASHA], name: "Upma", method: "Roast", oilLevel: "low" as const, spice: "mild" as const,
      prepMinutes: 15, packed: false, lines: [{ ingredientId: "semolina", grams: 50 }], portions: { [ASHA]: 1.2 }, totalLines: [],
      nutritionPerPerson: {}, engineVersion: "e2", promptVersion: "p2", checked: true,
    },
  };

  it("is ONE database call that carries every option, and returns the offer ids in order", async () => {
    const { db, calls } = fake({ rpcData: ["offer-a", "offer-b"] });
    const r = await store(db).offerSwaps("m1", [option, option]);
    expect(r).toEqual({ ok: true, offers: [{ index: 0, offerId: "offer-a" }, { index: 1, offerId: "offer-b" }] });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ kind: "rpc", name: "offer_swaps" });
    const args = calls[0].args as { p_meal: string; p_options: Row[] };
    expect(args.p_meal).toBe("m1");
    expect(args.p_options[0]).toEqual({
      portions: { [ASHA]: 1.2 },
      recipe: {
        name: "Upma", method: "Roast", prep_minutes: 15, oil_level: "low", spice: "mild", packed: false, engine_version: "e2", prompt_version: "p2",
        lines: [{ ingredient_id: "semolina", grams: 50 }],
      },
    });
  });

  it("a refusal or crash gives an error code", async () => {
    expect(await store(fake({ rpcError: "meal not found" }).db).offerSwaps("m1", [option])).toEqual({ ok: false, error: "no_such_meal" });
    expect(await store(fake({ throws: true }).db).offerSwaps("m1", [option])).toEqual({ ok: false, error: "save_failed" });
  });

  it("a reply that is not a list of ids is a failure, not an empty success", async () => {
    expect(await store(fake({ rpcData: "oops" }).db).offerSwaps("m1", [option])).toEqual({ ok: false, error: "save_failed" });
    expect(await store(fake({ rpcData: ["only-one"] }).db).offerSwaps("m1", [option, option])).toEqual({ ok: false, error: "save_failed" });
  });

  it("offers nothing without calling the database when there is nothing to offer", async () => {
    const { db, calls } = fake();
    expect(await store(db).offerSwaps("m1", [])).toEqual({ ok: true, offers: [] });
    expect(calls).toHaveLength(0);
  });
});

describe("saving a generated plan (AC-PLN-40)", () => {
  it("is ONE call to save_generated_plan and returns the new plan id", async () => {
    const { db, calls } = fake({ rpcData: "new-plan-id" });
    const r = await store(db).savePlan({ household_id: "h1", meals: [] });
    expect(r).toEqual({ ok: true, planId: "new-plan-id" });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ kind: "rpc", name: "save_generated_plan", args: { p: { household_id: "h1", meals: [] } } });
  });

  it("a refusal gives an error code and a reply without an id is a failure", async () => {
    expect(await store(fake({ rpcError: "a person in this plan is not in the household" }).db).savePlan({})).toEqual({ ok: false, error: "save_failed" });
    expect(await store(fake({ rpcData: true }).db).savePlan({})).toEqual({ ok: false, error: "save_failed" });
  });
});
