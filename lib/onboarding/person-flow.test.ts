import { describe, expect, it } from "vitest";
import { holder, household, TODAY } from "./fixtures";
import { loadPerson, partOfErrors, runFasting, runPerson, type PersonContext } from "./person-flow";
import type { HouseholdAnswers } from "./types";

type Call = { householdId: string; memberId?: string; get: (k: string) => unknown };

function ctx(opts: { answers?: HouseholdAnswers | null; person?: unknown; flush?: unknown } = {}) {
  const calls: Call[] = [];
  let finishes = 0;
  const c: PersonContext = {
    householdId: "h1",
    today: () => TODAY,
    submit: {
      answers: async () => (opts.answers === undefined ? null : opts.answers),
      person: async (householdId: string, form: { get(k: string): unknown }, memberId?: string) => {
        calls.push({ householdId, memberId, get: (k) => form.get(k) });
        return (opts.person ?? { ok: true, memberId: "new1" }) as never;
      },
      fasting: async (householdId: string, form: { get(k: string): unknown }, memberId: string) => {
        calls.push({ householdId, memberId, get: (k) => form.get(k) });
        return (opts.person ?? { ok: true, memberId }) as never;
      },
    } as never,
    finish: async () => {
      finishes++;
      return (opts.flush ?? { ok: true }) as never;
    },
  };
  return { c, calls, finishes: () => finishes };
}

const aarav = { id: "m2", isAccountHolder: false, name: "Aarav", relation: "child" as const, sex: "male" as const, ageYears: 8, heightCm: 128, weightKg: 26, goal: "healthy_growth" as const, activity: "moderate" as const, consentGiven: true };
const home = () => household([holder({ id: "m1" }), holder(aarav)]);

describe("opening the person form (AC-NAT-07)", () => {
  it("is empty for a new person and reads nothing", async () => {
    const t = ctx({ answers: null });
    expect(await loadPerson(t.c, undefined)).toEqual({ values: {}, errors: {} });
  });

  it("is filled from what is saved for an existing person, with their consent read from the records", async () => {
    const r = await loadPerson(ctx({ answers: home() }).c, "m2");
    expect(r.values.name).toEqual(["Aarav"]);
    expect(r.values.relation).toEqual(["child"]);
    expect(r.values.heightCm).toEqual(["128"]);
    expect(r.values.activity).toEqual(["moderate"]);
    expect(r.values.consent).toEqual(["on"]);
  });

  it("AC-ONB-38 shows a saved date of birth as day/month/year, with no age beside it", async () => {
    const h = household([holder({ id: "m1" }), holder({ ...aarav, ageYears: undefined, birthDate: "2018-05-10" })]);
    const r = await loadPerson(ctx({ answers: h }).c, "m2");
    expect(r.values.birthDate).toEqual(["10/05/2018"]);
    expect(r.values.ageYears).toEqual([]);
    expect(partOfErrors({ birthDate: "x" })).toBe(1);
  });

  it("cannot open the account holder or a stranger here", async () => {
    await expect(loadPerson(ctx({ answers: home() }).c, "m1")).rejects.toThrow("onboarding_unavailable");
    await expect(loadPerson(ctx({ answers: home() }).c, "nobody")).rejects.toThrow("onboarding_unavailable");
    await expect(loadPerson(ctx({ answers: null }).c, "m2")).rejects.toThrow("onboarding_unavailable");
  });
});

describe("saving a person (AC-NAT-09)", () => {
  it("hands the rules a form made from the values, for the right household and person", async () => {
    const t = ctx();
    const r = await runPerson(t.c, "m2", { name: ["Aarav"], relation: ["child"] });
    expect(r).toEqual({ ok: true, memberId: "new1" });
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0]).toMatchObject({ householdId: "h1", memberId: "m2" });
    expect(t.calls[0].get("name")).toBe("Aarav");
    expect(t.finishes()).toBe(1);
  });

  it("adds a new person when no id is given", async () => {
    const t = ctx();
    await runPerson(t.c, undefined, { name: ["Asha"] });
    expect(t.calls[0].memberId).toBeUndefined();
  });

  it("saves even when the rules refused, because a ticked consent box is a decision", async () => {
    const t = ctx({ person: { ok: false, errors: { name: "Enter a name" } } });
    const r = await runPerson(t.c, undefined, { consent: ["on"] });
    expect(r).toEqual({ ok: false, errors: { name: "Enter a name" } });
    expect(t.finishes()).toBe(1);
  });

  it("reports a failed save in plain words ahead of field errors", async () => {
    const t = ctx({ person: { ok: false, errors: { name: "x" } }, flush: { ok: false, error: "save_failed" } });
    const r = await runPerson(t.c, undefined, {});
    expect(r.ok ? {} : r.errors).toEqual({ form: "We could not save that. Nothing was changed. Please try again." });
    const stale = await runPerson(ctx({ flush: { ok: false, error: "stale" } }).c, "m2", {});
    expect(stale.ok ? "" : stale.errors.form).toMatch(/another window/);
  });
});

describe("saving only the fasting days", () => {
  it("sends the fasting form for that person and saves once", async () => {
    const t = ctx();
    expect(await runFasting(t.c, "m2", { fastMode: ["weekly"] })).toEqual({ ok: true, memberId: "m2" });
    expect(t.calls[0]).toMatchObject({ householdId: "h1", memberId: "m2" });
    expect(t.calls[0].get("fastMode")).toBe("weekly");
    expect(t.finishes()).toBe(1);
  });
  it("passes a refusal on", async () => {
    expect(await runFasting(ctx({ person: { ok: false, errors: { form: "x" } } }).c, "m2", {})).toEqual({ ok: false, errors: { form: "x" } });
  });
});

describe("which step shows a refusal", () => {
  it("sends the customer to the first step that has a refused field", () => {
    expect(partOfErrors({ name: "Enter a name" })).toBe(1);
    expect(partOfErrors({ ageYears: "x", diet: "y" })).toBe(1);
    expect(partOfErrors({ diet: "Choose a diet" })).toBe(2);
    expect(partOfErrors({ consent: "Please agree" })).toBe(2);
  });

  it("stays on the last step for a message that belongs to no field", () => {
    expect(partOfErrors({ form: "We could not save that." })).toBe(2);
    expect(partOfErrors({})).toBe(2);
  });
});
