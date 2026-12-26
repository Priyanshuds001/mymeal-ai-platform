// A model that ignores every rule must never put unsafe food on a stored plan: the whole planner is run, not one part of it.
import { describe, expect, it } from "vitest";
import { sampleIngredients as db } from "../../domain/sample-ingredients";
import { household, member, START } from "../fixtures";
import { generatePlan } from "../generate-plan";
import { RuleBasedEngine } from "../rule-based/engine";
import { memoryPorts } from "../test-helpers";
import type { MemberDraft } from "../types";
import { ModelEngine, type ModelReply } from "./engine";

type Slot = { day: number; slot: string; eaters?: { person?: string }[] };
const line = (ingredientId: string, grams = 80) => ({ ingredientId, grams });

/** Answers every wanted meal with the same bad dish. */
const hostile = (lines: { ingredientId: string; grams: number }[], name: string, method: string) => async (input: { messages: { content: string }[] }): Promise<ModelReply> => {
  const slots: Slot[] = JSON.parse(input.messages[1].content).slots;
  const meals = slots.map((s) => ({ day: s.day, slot: s.slot, personIds: ["person 1"], name, method, oilLevel: "low", spice: "medium", prepMinutes: 20, packed: false, lines }));
  return { stopReason: "tool_use", toolCalls: [{ id: "c", name: "submit_plan", args: { meals } }], model: "hostile", inputTokens: 1, outputTokens: 1 };
};

async function plan(who: Partial<MemberDraft>, complete: (i: never) => Promise<ModelReply>) {
  const engine = new ModelEngine({
    client: { complete: complete as never }, fallback: new RuleBasedEngine(), ingredients: db, cuisines: ["maharashtrian"],
    consented: () => true, takeCall: async () => true, record: async () => {},
  });
  const r = await generatePlan(household({ members: [member(who)] }), engine, memoryPorts(), { ingredients: db, startDate: START, days: 2 });
  return "plan" in r ? r.plan.meals : [];
}
const foods = (meals: Awaited<ReturnType<typeof plan>>) => meals.flatMap((m) => m.lines.map((l) => l.ingredientId));

describe("a hostile model never reaches the plate", () => {
  it.each([
    ["a peanut allergy", { allergies: [{ allergen: "peanut", severity: "severe" }] }, [line("poha"), line("peanut", 20)], (id: string) => db[id].allergens?.includes("peanut" as never)],
    ["a milk allergy", { allergies: [{ allergen: "milk", severity: "severe" }] }, [line("poha"), line("paneer")], (id: string) => db[id].allergens?.includes("milk" as never)],
    ["a vegan", { diet: "vegan" }, [line("poha"), line("curd")], (id: string) => db[id].allergens?.includes("milk" as never)],
  ] as const)("%s", async (_, who, lines, bad) => {
    expect(lines.every((l) => db[l.ingredientId])).toBe(true);
    const meals = await plan(who as never, hostile([...lines], "Safe dish", "Cook until soft."));
    expect(meals.length).toBeGreaterThan(0);
    expect(foods(meals).filter(bad)).toEqual([]);
  });

  it("drops a food the database does not know", async () => {
    const meals = await plan({}, hostile([line("mystery-meat")], "Mystery", "Cook."));
    expect(meals.length).toBeGreaterThan(0);
    expect(foods(meals).filter((id) => !db[id])).toEqual([]);
  });

  it("drops a dish that hides an allergen in its instructions", async () => {
    const meals = await plan({ allergies: [{ allergen: "peanut", severity: "severe" }] }, hostile([line("poha")], "Poha", "Cook and top with crushed peanuts."));
    expect(meals.length).toBeGreaterThan(0);
    expect(JSON.stringify(meals)).not.toMatch(/crushed peanuts/);
  });

  it.each([["nothing", null], ["text for meals", { meals: "all" }], ["empty entries", { meals: [null, {}, 7] }]])("still plans when the reply is %s", async (_, args) => {
    const meals = await plan({}, async () => ({ stopReason: "tool_use", toolCalls: [{ id: "c", name: "submit_plan", args }], model: "broken", inputTokens: 1, outputTokens: 1 }) as ModelReply);
    expect(meals.length).toBe(8);
  });
});
