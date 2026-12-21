import { describe, expect, it } from "vitest";
import { parseAbout, parseDay, parseFood, parseTastes } from "./form";
import { formLikeFrom } from "./form-like";
import { stepSpec, type ChoiceField, type Field } from "./form-spec";

const field = (fields: Field[], name: string) => fields.find((f) => f.name === name)!;
const options = (fields: Field[], name: string) => (field(fields, name) as ChoiceField).options.map((o) => o.value);

describe("what each onboarding step asks (AC-NAT-07, 10)", () => {
  it("has four steps with a title, a subtitle and fields", () => {
    for (const s of [1, 2, 3, 4] as const) {
      const spec = stepSpec(s, { offerFlags: false });
      expect(spec.step).toBe(s);
      expect(spec.title).toMatch(/\w/);
      expect(spec.subtitle).toMatch(/\w/);
      expect(spec.fields.length).toBeGreaterThan(0);
    }
    expect(stepSpec(4, { offerFlags: false }).submitLabel).toBe("Done");
    expect(stepSpec(1, { offerFlags: false }).submitLabel).toBe("Next");
  });

  it("gives every field a label and a unique name", () => {
    for (const s of [1, 2, 3, 4] as const) {
      const { fields } = stepSpec(s, { offerFlags: true });
      const names = fields.map((f) => f.name);
      expect(new Set(names).size).toBe(names.length);
      for (const f of fields) expect("legend" in f ? f.legend : f.label).toMatch(/\w/);
    }
  });

  it("asks for consent on steps 1 and 3 and nowhere else", () => {
    expect(stepSpec(1, { offerFlags: false }).fields.some((f) => f.name === "consent")).toBe(true);
    expect(stepSpec(3, { offerFlags: false }).fields.some((f) => f.name === "consent")).toBe(true);
    expect(stepSpec(2, { offerFlags: false }).fields.some((f) => f.name === "consent")).toBe(false);
    expect(stepSpec(4, { offerFlags: false }).fields.some((f) => f.name === "consent")).toBe(false);
  });

  it("step 1: every choice offered is one the rules accept", () => {
    const { fields } = stepSpec(1, { offerFlags: false });
    for (const v of options(fields, "sex")) expect(parseAbout(formLikeFrom({ sex: [v] })).sex).toBe(v);
    for (const v of options(fields, "goal")) expect(parseAbout(formLikeFrom({ goal: [v] })).goal).toBe(v);
    for (const v of options(fields, "pace")) expect(parseAbout(formLikeFrom({ pace: [v] })).pace).toBe(v);
    expect(options(fields, "goal")).toEqual(expect.arrayContaining(["lose", "maintain", "gain", "healthy_growth"]));
  });

  it("step 2: every activity, meal, visit window and fasting choice is accepted", () => {
    const { fields } = stepSpec(2, { offerFlags: false });
    for (const v of options(fields, "activity")) expect(parseDay(formLikeFrom({ activity: [v] })).member.activity).toBe(v);
    const meals = options(fields, "mealsWanted");
    expect(parseDay(formLikeFrom({ mealsWanted: meals })).household.mealsWanted).toEqual(meals);
    const windows = options(fields, "visitWindows");
    expect(parseDay(formLikeFrom({ visitWindows: windows })).household.visitWindows).toEqual(windows);
    const days = options(fields, "fastWeekdays");
    expect(days).toHaveLength(7);
    const fastModes = options(fields, "fastMode");
    expect(fastModes).toEqual(["none", "weekly", "festival"]);
    for (const t of options(fields, "fastType")) {
      const r = parseDay(formLikeFrom({ fastMode: ["weekly"], fastWeekdays: ["0"], fastType: [t] }));
      expect(r.member.fasting).toEqual([{ kind: "weekday", weekday: 0, type: t }]);
    }
  });

  it("step 3: every diet, allergy and condition choice is understood", () => {
    const { fields } = stepSpec(3, { offerFlags: true });
    for (const v of options(fields, "diet")) expect(parseFood(formLikeFrom({ diet: [v] })).member.diet).toBeDefined();
    for (const v of options(fields, "allergyPicks")) {
      const m = parseFood(formLikeFrom({ allergyPicks: [v] })).member;
      expect(m.allergiesDeclared).toBe(true);
      expect(m.allergies).toHaveLength(1);
      expect(m.typedAllergies).toBeUndefined();
    }
    for (const v of options(fields, "conditionPicks")) {
      const m = parseFood(formLikeFrom({ conditionPicks: [v] })).member;
      expect(m.conditionsDeclared).toBe(true);
      expect(m.typedConditions).toBeUndefined();
    }
  });

  it("step 3: pregnancy and breastfeeding are offered only when asked for", () => {
    const withFlags = options(stepSpec(3, { offerFlags: true }).fields, "conditionPicks");
    const without = options(stepSpec(3, { offerFlags: false }).fields, "conditionPicks");
    expect(withFlags).toEqual(expect.arrayContaining(["Pregnancy", "Breastfeeding"]));
    expect(without).not.toContain("Pregnancy");
    expect(without).not.toContain("Breastfeeding");
    expect(without).toContain("None");
  });

  it("step 4: every cuisine, spice, oil and kitchen choice is accepted", () => {
    const { fields } = stepSpec(4, { offerFlags: false });
    const cuisines = options(fields, "cuisines");
    expect(parseTastes(formLikeFrom({ cuisines })).cuisines).toEqual(cuisines);
    for (const v of options(fields, "spice")) expect(parseTastes(formLikeFrom({ cuisines: [], spice: [v] })).spice).toBe(v);
    for (const v of options(fields, "oil")) expect(parseTastes(formLikeFrom({ cuisines: [], oil: [v] })).oil).toBeDefined();
    const kit = options(fields, "equipment");
    expect(parseTastes(formLikeFrom({ cuisines: [], equipment: kit })).equipment).toEqual(kit);
  });
});
