import { describe, expect, it } from "vitest";
import { parsePlanOutput } from "./schemas";

const good = () => ({
  engineVersion: "e1",
  promptVersion: "p1",
  meals: [
    {
      day: 0,
      slot: "breakfast",
      personIds: ["asha"],
      name: "Poha",
      method: "Sauté onion, add poha, steam.",
      oilLevel: "low",
      spice: "medium",
      prepMinutes: 20,
      lines: [{ ingredientId: "poha", grams: 60 }],
    },
  ],
});

describe("engine output schema (AC-AI-04)", () => {
  it("accepts a well-formed plan", () => {
    const r = parsePlanOutput(good());
    expect(r.ok).toBe(true);
  });

  it("rejects text where a number is expected", () => {
    const g: any = good();
    g.meals[0].lines[0].grams = "60";
    expect(parsePlanOutput(g).ok).toBe(false);
  });

  it("rejects a negative or zero quantity", () => {
    for (const grams of [-5, 0]) {
      const g: any = good();
      g.meals[0].lines[0].grams = grams;
      expect(parsePlanOutput(g).ok).toBe(false);
    }
  });

  it("rejects a missing field and a non-object", () => {
    const g: any = good();
    delete g.meals[0].method;
    expect(parsePlanOutput(g).ok).toBe(false);
    expect(parsePlanOutput("not json").ok).toBe(false);
    expect(parsePlanOutput(null).ok).toBe(false);
  });

  it("AC-AI-19 rejects a meal with no ingredients (a water-only fast is never planned)", () => {
    const g: any = good();
    g.meals[0].lines = [];
    expect(parsePlanOutput(g).ok).toBe(false);
  });

  it("AC-AI-06 drops any nutrition the engine states", () => {
    const g: any = good();
    g.meals[0].nutrition = { kcal: 1 };
    const r = parsePlanOutput(g);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.plan.meals[0]).not.toHaveProperty("nutrition");
  });
});

describe("diagnosis and treatment text (AC-AI-08, SAF-07)", () => {
  it.each(["Cure for diabetes bowl", "We diagnose PCOS here", "Treatment for acidity", "Prescribe this daily"])(
    "rejects %s in a dish name",
    (name) => {
      const g: any = good();
      g.meals[0].name = name;
      expect(parsePlanOutput(g).ok).toBe(false);
    },
  );

  it("rejects it in the method and in notes", () => {
    const a: any = good();
    a.meals[0].method = "This will cure your thyroid.";
    expect(parsePlanOutput(a).ok).toBe(false);
    const b: any = good();
    b.notes = ["Diagnosed with anaemia"];
    expect(parsePlanOutput(b).ok).toBe(false);
  });

  it("does not trip on ordinary food words", () => {
    const g: any = good();
    g.meals[0].name = "Procure-free curd rice";
    g.meals[0].method = "Secure the lid and cook.";
    expect(parsePlanOutput(g).ok).toBe(true);
  });
});
