// Spec 030: the dietitian's tools.
import { describe, expect, it } from "vitest";
import { sampleIngredients as db } from "../../domain/sample-ingredients";
import type { Person } from "../types";
import { runTool, toolDefinitions, type ToolContext } from "./tools";

const person = (over: Partial<Person> = {}): Person => ({
  id: "real-id", name: "Asha Kulkarni", sex: "female", ageYears: 34, heightCm: 162, weightKg: 63, targetWeightKg: 63, goal: "maintain",
  paceKgPerWeek: 0, activity: "light", diet: "vegetarian", allergies: [{ allergen: "peanut", severity: "severe" }],
  unmappedAllergies: [], conditions: [], unmappedConditions: [], medicines: [], pregnant: false, breastfeeding: false, ...over,
});
const ctx = (p = person()): ToolContext => ({ people: new Map([["person 1", p]]), ingredients: db, answers: new Map() });
type Found = { ingredients: { id: string }[] };

describe("dietitian tools", () => {
  it("AC-DIE-01 works out targets in code", () => {
    const r = runTool(ctx(), "get_targets", { person: "person 1" }) as { kcalPerDay: number; proteinG: number; mostGramsPerServing: Record<string, number> };
    expect(r.kcalPerDay).toBeGreaterThan(1200);
    expect(r.proteinG).toBeGreaterThan(50);
    expect(r.mostGramsPerServing.salt).toBe(5);
  });

  it("AC-DIE-02 offers only what everyone may eat", () => {
    const ids = (runTool(ctx(), "find_ingredients", { people: ["person 1"] }) as Found).ingredients.map((i) => i.id);
    expect(ids).toContain("moong_dal");
    for (const no of ["peanut", "groundnut_oil", "chicken", "egg"]) expect(ids).not.toContain(no);
    const fasting = (runTool(ctx(), "find_ingredients", { people: ["person 1"], fasting: "upvas_food" }) as Found).ingredients.map((i) => i.id);
    expect(fasting).not.toContain("wheat_flour");
  });

  it("AC-DIE-02 takes an empty fast as no fast, and tells the provider it may be empty", () => {
    for (const name of ["find_ingredients", "check_dish"]) {
      const schema = toolDefinitions(["poha"]).find((t) => t.name === name)!.parameters as unknown as { properties: { fasting: { type: string[]; enum: unknown[] } }; required: string[] };
      expect(schema.properties.fasting.type).toContain("null");
      expect(schema.properties.fasting.enum).toContain(null);
      expect(schema.required).not.toContain("fasting");
    }
    const dish = { people: ["person 1"], slot: "lunch", lines: [{ ingredientId: "wheat_flour", grams: 60 }] };
    expect(runTool(ctx(), "check_dish", { ...dish, fasting: null })).toEqual(runTool(ctx(), "check_dish", dish));
    expect(runTool(ctx(), "check_dish", { ...dish, fasting: null })).toMatchObject({ ok: true });
  });

  it("AC-DIE-03 checks a dish and gives each portion", () => {
    const bad = runTool(ctx(), "check_dish", { people: ["person 1"], slot: "lunch", lines: [{ ingredientId: "peanut", grams: 20 }] }) as { ok: boolean; problems: unknown[] };
    expect(bad.ok).toBe(false);
    const good = runTool(ctx(), "check_dish", { people: ["person 1"], slot: "lunch", lines: [{ ingredientId: "moong_dal", grams: 60 }] }) as { ok: boolean; perPerson: { kcal: number; portion: number }[] };
    expect(good.ok).toBe(true);
    expect(good.perPerson[0].portion).toBeGreaterThan(0);
  });

  it("AC-AI-32 says when a safe dish is a poor choice, without naming the condition", () => {
    const shake = { people: ["person 1"], slot: "snack", lines: [{ ingredientId: "banana", grams: 120 }, { ingredientId: "milk", grams: 200 }] };
    const r = runTool(ctx(person({ conditions: ["diabetes"] })), "check_dish", shake);
    expect(r).toMatchObject({ ok: true, poorChoice: ["banana"] });
    expect(JSON.stringify(r)).not.toContain("diabetes");
    expect(runTool(ctx(), "check_dish", shake)).not.toHaveProperty("poorChoice");
  });

  it("AC-DIE-10 never returns a name, an id or typed words", () => {
    const c = ctx(person({ unmappedAllergies: ["my secret brinjal"] }));
    const all = JSON.stringify([
      runTool(c, "get_targets", { person: "person 1" }),
      runTool(c, "find_ingredients", { people: ["person 1"] }),
      runTool(c, "check_dish", { people: ["person 1"], slot: "lunch", lines: [{ ingredientId: "moong_dal", grams: 60 }] }),
    ]);
    for (const secret of ["secret brinjal", "Asha", "real-id"]) expect(all).not.toContain(secret);
  });

  it("refuses arguments it does not know", () => {
    expect(runTool(ctx(), "get_targets", { person: "person 9" })).toHaveProperty("error");
    expect(runTool(ctx(), "check_dish", { people: ["person 1"], slot: "brunch", lines: [] })).toHaveProperty("error");
    expect(runTool(ctx(), "drop_table", null)).toHaveProperty("error");
  });
});
