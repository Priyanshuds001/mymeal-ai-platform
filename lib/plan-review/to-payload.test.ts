import { describe, expect, it } from "vitest";
import { household } from "../ai/fixtures";
import { generatePlan } from "../ai/generate-plan";
import { RuleBasedEngine } from "../ai/rule-based/engine";
import { memoryPorts } from "../ai/test-helpers";
import { sampleIngredients } from "../domain/sample-ingredients";
import { START } from "./fixtures";
import { toSavePayload } from "./to-payload";

async function stored() {
  const h = household();
  const r = await generatePlan(h, new RuleBasedEngine(), memoryPorts(), { ingredients: sampleIngredients, startDate: START });
  if (r.status !== "validated" && r.status !== "pending_dietitian_review") throw new Error("fixture plan failed");
  return { plan: r.plan, h };
}

describe("a generated plan as the database payload (AC-PLN-40)", () => {
  it("carries the plan fields", async () => {
    const { plan, h } = await stored();
    const p = toSavePayload(plan, { fasting: [{ memberId: "asha", day: 1, type: "upvas_food" }] });
    expect(p.household_id).toBe(h.id);
    expect(p.start_date).toBe(START);
    expect(p.status).toBe(plan.status);
    expect(p.engine_version).toBe(plan.engineVersion);
    expect(p.prompt_version).toBe(plan.promptVersion);
    expect(p.defaults).toEqual(plan.defaults);
    expect(p.skipped_members).toEqual(plan.skipped);
    expect(p.reasons).toEqual(plan.reviewReasons);
    expect(p.fasting).toEqual([{ memberId: "asha", day: 1, type: "upvas_food" }]);
    expect(p.open_unsafe_flags).toBe(0);
  });

  it("the end date is the last meal's day", async () => {
    const { plan } = await stored();
    const last = Math.max(...plan.meals.map((m) => m.day));
    const p = toSavePayload(plan, { fasting: [] });
    const d = new Date(`${START}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + last);
    expect(p.end_date).toBe(d.toISOString().slice(0, 10));
  });

  it("each meal has its date, recipe with lines, and eaters with portions", async () => {
    const { plan } = await stored();
    const p = toSavePayload(plan, { fasting: [] });
    expect(p.meals).toHaveLength(plan.meals.length);
    const m0 = plan.meals[0];
    const out = p.meals[0];
    expect(out.slot).toBe(m0.slot);
    expect(out.slot_date).toBe(START);
    expect(out.recipe).toMatchObject({ name: m0.name, method: m0.method, prep_minutes: m0.prepMinutes, oil_level: m0.oilLevel, spice: m0.spice, packed: m0.packed });
    expect(out.recipe.lines).toEqual(m0.lines.map((l) => ({ ingredient_id: l.ingredientId, grams: l.grams })));
    expect(out.eaters).toEqual(m0.personIds.map((id) => ({ profile_id: id, portion: m0.portions[id] })));
  });

  it("a plan waiting for review is flagged medical", async () => {
    const { plan } = await stored();
    expect(toSavePayload({ ...plan, status: "pending_dietitian_review" }, { fasting: [] }).medical_flag).toBe(true);
    expect(toSavePayload({ ...plan, status: "validated" }, { fasting: [], medicalFlag: true }).medical_flag).toBe(true);
    expect(toSavePayload({ ...plan, status: "validated" }, { fasting: [] }).medical_flag).toBe(false);
  });

  it("a rejected plan is never saved", async () => {
    const { plan } = await stored();
    expect(() => toSavePayload({ ...plan, status: "rejected" }, { fasting: [] })).toThrow(/rejected/);
  });
});
