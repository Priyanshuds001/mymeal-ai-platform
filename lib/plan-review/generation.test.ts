import { describe, expect, it } from "vitest";
import { household, member } from "../ai/fixtures";
import { RuleBasedEngine } from "../ai/rule-based/engine";
import { addPeanut, wrapEngine } from "../ai/test-helpers";
import { CUSTOMER_MESSAGE } from "../ai/generate-plan";
import { ALLERGY_WAITING_MESSAGE } from "./generation";
import { sampleIngredients } from "../domain/sample-ingredients";
import type { HouseholdDraft } from "../ai/types";
import { createPlanGeneration, type GenerationDeps, type LogRow } from "./generation";

const NOW = new Date("2026-12-19T10:00:00Z"); // 15:30 in India on the 19th: dinner that day can still be cooked

function setup(over: Partial<GenerationDeps> = {}, draft: HouseholdDraft | null = household({ id: "h-1", members: [member({ id: "p-1" })] })) {
  const saved: Record<string, unknown>[] = [];
  const logs: LogRow[][] = [];
  const asked: string[] = [];
  const deps: GenerationDeps = {
    buildDraft: async (id, start) => (asked.push(`${id}@${start}`), draft),
    findPlan: async () => null,
    savePlan: async (p) => (saved.push(p), { ok: true, planId: "db-plan-1" }),
    writeLog: async (rows) => (logs.push(rows), true),
    engine: new RuleBasedEngine(),
    ingredients: sampleIngredients,
    now: () => NOW,
    ...over,
  };
  return { gen: createPlanGeneration(deps), saved, logs, asked };
}

const nutty = () => household({ id: "h-1", members: [member({ id: "p-1", allergies: [{ allergen: "peanut", severity: "severe" }] })] });
const oneBadDay = () => wrapEngine(new RuleBasedEngine(), (raw, _r, call) => (call === 1 ? addPeanut(raw, (m) => m.day === 2) : raw));

describe("generation (AC-PLN-40, AC-AI-24)", () => {
  it("plans the week that starts today when dinner can still be cooked, and saves it once", async () => {
    const { gen, saved, asked } = setup();
    const r = await gen.run("h-1");
    expect(r).toMatchObject({ status: "saved", planId: "db-plan-1", planStatus: "validated" });
    expect(asked).toEqual(["h-1@2026-12-19"]);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ household_id: "h-1", start_date: "2026-12-19", status: "validated" });
    expect((saved[0].meals as unknown[]).length).toBeGreaterThan(0);
  });

  it("leaves out today's meals that are already too close", async () => {
    const { gen, saved } = setup();
    await gen.run("h-1");
    const today = (saved[0].meals as { slot_date: string; slot: string }[]).filter((m) => m.slot_date === "2026-12-19");
    expect(today.map((m) => m.slot)).toEqual(["dinner"]);
  });

  it("starts on the day the customer chose and stops at their last date", async () => {
    const { gen, saved } = setup();
    await gen.run("h-1", { from: "2026-12-24", until: "2026-12-26" });
    expect(saved[0]).toMatchObject({ start_date: "2026-12-24", end_date: "2026-12-26" });
  });

  it("refuses a date in the past or a last date before the start", async () => {
    const { gen, saved } = setup();
    expect(await gen.run("h-1", { from: "2026-12-18" })).toEqual({ status: "bad_dates" });
    expect(await gen.run("h-1", { from: "2026-12-24", until: "2026-12-23" })).toEqual({ status: "bad_dates" });
    expect(saved).toEqual([]);
  });

  it("starts after a week the customer already confirmed", async () => {
    const week = (startDate: string, endDate: string) => ({ planId: startDate, startDate, endDate });
    const { gen, saved } = setup({ confirmedWeeks: async () => [week("2026-12-18", "2026-12-22"), week("2026-12-21", "2026-12-25")] });
    await gen.run("h-1", { from: "2026-12-20" });
    expect(saved[0]).toMatchObject({ start_date: "2026-12-26" }); // both confirmed weeks are passed over
  });

  it("stops where a later confirmed week begins", async () => {
    const { gen, saved } = setup({ confirmedWeeks: async () => [{ planId: "later", startDate: "2026-12-23", endDate: "2026-12-29" }] });
    await gen.run("h-1", { from: "2026-12-20" });
    expect(saved[0]).toMatchObject({ start_date: "2026-12-20", end_date: "2026-12-22" });
  });

  it("a plan that needs a dietitian is saved as waiting and flagged medical", async () => {
    const sick = household({ id: "h-1", members: [member({ id: "p-1", conditions: ["diabetes"] })] });
    const { gen, saved } = setup({}, sick);
    const r = await gen.run("h-1");
    expect(r).toMatchObject({ status: "saved", planStatus: "pending_dietitian_review" });
    expect(saved[0]).toMatchObject({ status: "pending_dietitian_review", medical_flag: true });
  });

  it("does not make a second plan for the same start date", async () => {
    const { gen, saved, asked } = setup({ findPlan: async () => "existing-plan" });
    expect(await gen.run("h-1")).toEqual({ status: "exists", planId: "existing-plan" });
    expect(saved).toEqual([]);
    expect(asked).toEqual(["h-1@2026-12-19"]); // the answers say which day can still be cooked, so they are read first
  });

  it("asks for more details instead of guessing, and saves nothing", async () => {
    const { gen, saved } = setup({}, household({ id: "h-1", members: [member({ id: "p-1", heightCm: undefined })] }));
    const r = await gen.run("h-1");
    expect(r.status).toBe("needs_input");
    expect(saved).toEqual([]);
  });

  it("a household that cannot be read is 'needs_input', not a crash", async () => {
    const { gen, saved } = setup({}, null);
    expect((await gen.run("h-1")).status).toBe("needs_input");
    expect(saved).toEqual([]);
  });

  it("MYAI-016 says a typed allergy is waiting, instead of that a plan is being prepared", async () => {
    const home = nutty();
    home.members[0].unmappedAllergies = ["drumstick"];
    const { gen, saved } = setup({}, home);
    expect(await gen.run("h-1")).toEqual({ status: "rejected", message: ALLERGY_WAITING_MESSAGE });
    expect(saved).toEqual([]);
  });

  it("two requests at once make one plan", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const saved: unknown[] = [];
    const { gen } = setup({ savePlan: async (p) => (await gate, saved.push(p), { ok: true, planId: "db-plan-1" }) });
    const first = gen.run("h-1");
    await new Promise((r) => setTimeout(r, 20));
    expect((await gen.run("h-1")).status).toBe("already_running");
    release();
    expect((await first).status).toBe("saved");
    expect(saved).toHaveLength(1);
  });

  it("when the engine never gives a safe plan, nothing is saved and staff are told", async () => {
    const engine = wrapEngine(new RuleBasedEngine(), (raw) => addPeanut(raw, () => true));
    const { gen, saved, logs } = setup({ engine }, nutty());
    const r = await gen.run("h-1");
    expect(r).toEqual({ status: "rejected", message: CUSTOMER_MESSAGE });
    expect(saved).toEqual([]);
    const escalated = logs.flat().filter((l) => l.outcome === "escalated");
    expect(escalated).toHaveLength(1);
    expect(escalated[0]).toMatchObject({ plan_id: null, rule_id: "GENERATION_REJECTED" });
    expect(JSON.stringify(escalated[0].detail)).toContain("h-1");
  });

  it("blocked meals are logged against the real plan id once the plan is saved", async () => {
    const { gen, logs } = setup({ engine: oneBadDay() }, nutty());
    expect((await gen.run("h-1")).status).toBe("saved");
    const rows = logs.flat();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((l) => l.plan_id === "db-plan-1" && l.outcome === "blocked")).toBe(true);
  });

  it("a plan that cannot be saved is reported, and no log rows point at it", async () => {
    const { gen, logs } = setup({ engine: oneBadDay(), savePlan: async () => ({ ok: false, error: "save_failed" }) }, nutty());
    expect(await gen.run("h-1")).toEqual({ status: "save_failed" });
    expect(logs).toEqual([]);
  });

  it("a lost log write does not undo a saved plan", async () => {
    const { gen } = setup({ engine: oneBadDay(), writeLog: async () => false }, nutty());
    expect(await gen.run("h-1")).toMatchObject({ status: "saved", planId: "db-plan-1", logWritten: false });
  });
});

describe("AC-ADX-17 weekly generation switched off", () => {
  it("refuses before anything is read or saved", async () => {
    const { gen, saved, asked } = setup({ switchedOff: async () => true });
    expect(await gen.run("h-1")).toEqual({ status: "switched_off" });
    expect(asked).toEqual([]);
    expect(saved).toEqual([]);
  });
});

describe("a change made while the plan is being made (AC-SF2-03)", () => {
  it("reads the health stamp before the answers and sends it with the plan", async () => {
    const order: string[] = [];
    const { gen, saved } = setup({
      healthStamp: async () => (order.push("stamp"), "stamp-1"),
      buildDraft: async () => (order.push("draft"), household({ id: "h-1", members: [member({ id: "p-1" })] })),
    });
    await gen.run("h-1");
    expect(order).toEqual(["stamp", "draft"]);
    expect(saved[0]).toMatchObject({ health_stamp: "stamp-1" });
  });
});
