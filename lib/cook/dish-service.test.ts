import { describe, expect, it } from "vitest";
import { cookDishes, type DishPort, type DishRow } from "./dish-service";

const MEAL = "11111111-1111-4111-8111-111111111111";
function port(over: Partial<DishPort> = {}) {
  const saved: { dishes: string[]; rows: DishRow[] }[] = [];
  const p: DishPort = {
    visit: async () => ({ householdId: "h", day: "2026-12-22", slot: "breakfast", planned: "Besan chilla" }),
    eaters: async () => [{ id: "p1", name: "Asha", diet: "vegetarian", allergies: ["peanut"], unmappedAllergies: [] }],
    store: async (_meal, dishes, rows) => void saved.push({ dishes, rows }),
    ...over,
  };
  return { p, saved };
}

describe("AC-CKR-11 the dishes route", () => {
  it("refuses a body that is not a request", async () => {
    for (const body of [null, {}, { mealId: "x" }, { mealId: MEAL, check: "Poha" }, { mealId: MEAL, check: Array(41).fill("a") }])
      expect(await cookDishes(port().p, body)).toEqual({ status: "bad_request" });
  });
  it("says nothing about a visit that is not this cook's", async () => {
    expect(await cookDishes(port({ visit: async () => null }).p, { mealId: MEAL, turn: 0 })).toEqual({ status: "not_yours" });
  });
  it("suggests safe dishes with their details and records each check", async () => {
    const { p, saved } = port();
    const r = await cookDishes(p, { mealId: MEAL, turn: 0 });
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.suggestions!.length).toBeGreaterThan(0);
    expect(r.suggestions!.length).toBeLessThanOrEqual(3);
    expect(r.suggestions!.map((s) => s.name)).not.toContain("Poha with peanuts");
    expect(r.suggestions![0]).toMatchObject({ method: expect.any(String), kcal: expect.any(Number), proteinG: expect.any(Number) });
    expect(saved[0].rows.every((x) => x.ok)).toBe(true);
    expect(saved[0].dishes).toEqual(r.suggestions!.map((s) => s.name.toLowerCase()));
  });
  it("checks chosen dishes, and leaves a typed one unrecorded", async () => {
    const { p, saved } = port();
    const r = await cookDishes(p, { mealId: MEAL, check: ["Poha with peanuts", "Aunty special"] });
    expect(r).toEqual({ status: "ok", results: [{ dish: "Poha with peanuts", profileId: "p1", ok: false, reason: "contains peanut, which Asha avoids" }] });
    expect(saved[0]).toEqual({ dishes: ["poha with peanuts", "aunty special"], rows: [{ dish: "poha with peanuts", profileId: "p1", ok: false, reason: "contains peanut, which Asha avoids" }] });
  });
  it("records a typed dish that names a food someone avoids, so the database refuses it", async () => {
    const { p, saved } = port();
    await cookDishes(p, { mealId: MEAL, check: ["Peanut chikki"] });
    expect(saved[0].rows).toEqual([{ dish: "peanut chikki", profileId: "p1", ok: false, reason: "contains peanut, which Asha avoids" }]);
  });
  it("does not judge today's planned dish by its name: the plan was checked by its ingredients", async () => {
    const { p, saved } = port({ visit: async () => ({ householdId: "h", day: "2026-12-22", slot: "breakfast", planned: "Bhel without peanuts" }) });
    await cookDishes(p, { mealId: MEAL, check: ["Bhel without peanuts"] });
    expect(saved[0].rows).toEqual([]);
  });
});
