import { describe, expect, it } from "vitest";
import { swapOffers, type SwapContext } from "./swap-offers";

const people = [
  { id: "p1", name: "Asha" },
  { id: "p2", name: "Ravi" },
];

function ctx(result: unknown, opts: { planId?: string | null; loaded?: boolean } = {}): { c: SwapContext; asked: [string, string][] } {
  const asked: [string, string][] = [];
  const planId = opts.planId === undefined ? "plan1" : opts.planId;
  const c = {
    planId,
    loaded: opts.loaded === false ? null : { plan: { people } },
    actions: {
      swapOptions: async (id: string, key: string) => {
        asked.push([id, key]);
        return result;
      },
    },
  } as unknown as SwapContext;
  return { c, asked };
}

const option = (offerId: string, name: string) => ({
  offerId,
  meal: { name, personIds: ["p1", "p2"], nutritionPerPerson: { p1: { kcal: 412.6, proteinG: 18.4, carbsG: 60.5, fatG: 9.9 }, p2: { kcal: 530.2, proteinG: 23.6, carbsG: 77, fatG: 12.1 } } },
});

describe("swap choices for one meal (AC-NAT-07, AC-NAT-09)", () => {
  it("asks about the household's own plan and the meal it was given", async () => {
    const { c, asked } = ctx({ ok: true, options: [] });
    await swapOffers(c, "0:lunch");
    expect(asked).toEqual([["plan1", "0:lunch"]]);
  });

  it("turns each offer into a name, the server's offer id and figures per person", async () => {
    const { c } = ctx({ ok: true, options: [option("o1", "Dal khichdi")] });
    const r = await swapOffers(c, "0:lunch");
    expect(r).toEqual({
      ok: true,
      options: [{ offerId: "o1", name: "Dal khichdi", perPerson: [{ personId: "p1", name: "Asha", kcal: 413, proteinG: 18, carbsG: 61, fatG: 10 }, { personId: "p2", name: "Ravi", kcal: 530, proteinG: 24, carbsG: 77, fatG: 12 }] }],
    });
  });

  it("says nothing is offered, without an error, when no safe alternative exists", async () => {
    const { c } = ctx({ ok: true, options: [] });
    expect(await swapOffers(c, "0:lunch")).toEqual({ ok: true, options: [] });
  });

  it("falls back to the id when a person's name is not known", async () => {
    const odd = { offerId: "o2", meal: { name: "Poha", personIds: ["zz"], nutritionPerPerson: { zz: { kcal: 300, proteinG: 1, carbsG: 2, fatG: 3 } } } };
    const { c } = ctx({ ok: true, options: [odd] });
    const r = await swapOffers(c, "0:lunch");
    expect(r.ok && r.options[0].perPerson).toEqual([{ personId: "zz", name: "zz", kcal: 300, proteinG: 1, carbsG: 2, fatG: 3 }]);
  });

  it("gives the reason in plain words when the rules refuse", async () => {
    const { c } = ctx({ ok: false, error: "too_late_to_swap" });
    const r = await swapOffers(c, "0:lunch");
    expect(r).toEqual({ ok: false, message: "It is too late to swap this dish. A dish can be swapped until your cook's visit starts." });
  });

  it("tells the customer to try again when the server could not prepare swaps", async () => {
    const { c } = ctx({ ok: false, error: "save_failed" });
    const r = await swapOffers(c, "0:lunch");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toMatch(/try again/i);
  });

  it("never shows a database code for a code it does not know", async () => {
    const { c } = ctx({ ok: false, error: "pg_9999_internal" });
    const r = await swapOffers(c, "0:lunch");
    expect(!r.ok && r.message).not.toMatch(/pg_9999/);
    expect(!r.ok && r.message).toMatch(/nothing was changed/i);
  });

  it("has nothing to offer for someone with no plan, and does not ask the rules", async () => {
    const { c, asked } = ctx({ ok: true, options: [] }, { planId: null, loaded: false });
    const r = await swapOffers(c, "0:lunch");
    expect(r).toEqual({ ok: false, message: "You do not have a plan yet." });
    expect(asked).toEqual([]);
  });
});
