import { describe, expect, it } from "vitest";
import { holder, household, TODAY } from "./fixtures";
import { loadStep, runStep, type StepContext } from "./step-flow";
import type { HouseholdAnswers } from "./types";

type StepCall = { householdId: string; holderId: string; step: number; get: (k: string) => unknown };

function ctx(opts: { answers?: HouseholdAnswers | null; step?: unknown; flush?: unknown } = {}) {
  const calls: StepCall[] = [];
  let finishes = 0;
  const c: StepContext = {
    householdId: "h1",
    holderId: "m1",
    today: () => TODAY,
    submit: {
      answers: async () => (opts.answers === undefined ? null : opts.answers),
      step: async (householdId: string, holderId: string, step: number, form: { get(k: string): unknown }) => {
        calls.push({ householdId, holderId, step, get: (k) => form.get(k) });
        return (opts.step ?? { ok: true, next: 2 }) as never;
      },
    } as never,
    finish: async () => {
      finishes++;
      return (opts.flush ?? { ok: true }) as never;
    },
  };
  return { c, calls, finishes: () => finishes };
}

const answers = (over = {}) => household([holder({ id: "m1", sex: "female", ageYears: 34, heightCm: 160, weightKg: 64, goal: "lose", pace: "steady", consentGiven: true, ...over })]);

describe("opening a step (AC-NAT-07)", () => {
  it("fills step 1 from what is saved, with the consent tick read from the records", async () => {
    const { c } = ctx({ answers: answers() });
    const r = await loadStep(c, 1);
    expect(r.values.sex).toEqual(["female"]);
    expect(r.values.heightCm).toEqual(["160"]);
    expect(r.values.consent).toEqual(["on"]);
    expect(r.errors).toEqual({});
  });

  it("shows consent unticked when none was given", async () => {
    const { c } = ctx({ answers: answers({ consentGiven: false }) });
    expect((await loadStep(c, 1)).values.consent).toEqual([]);
    expect((await loadStep(c, 3)).values.consent).toEqual([]);
  });

  it("offers pregnancy only where the saved sex and age make sense", async () => {
    expect((await loadStep(ctx({ answers: answers({ sex: "female", ageYears: 30 }) }).c, 3)).offerFlags).toBe(true);
    expect((await loadStep(ctx({ answers: answers({ sex: "male", ageYears: 30 }) }).c, 3)).offerFlags).toBe(false);
    expect((await loadStep(ctx({ answers: answers({ sex: undefined }) }).c, 3)).offerFlags).toBe(false);
  });

  it("fills steps 2 and 4 from the household", async () => {
    const h = household([holder({ id: "m1", activity: "light", consentGiven: true })], { mealsWanted: ["lunch"], cuisines: ["South Indian"] });
    expect((await loadStep(ctx({ answers: h }).c, 2)).values.mealsWanted).toEqual(["lunch"]);
    expect((await loadStep(ctx({ answers: h }).c, 4)).values.cuisines).toEqual(["South Indian"]);
  });

  it("refuses when the household or the person is not found", async () => {
    await expect(loadStep(ctx({ answers: null }).c, 1)).rejects.toThrow("onboarding_unavailable");
    await expect(loadStep(ctx({ answers: household([holder({ id: "someone-else" })]) }).c, 1)).rejects.toThrow("onboarding_unavailable");
  });
});

describe("pressing Next (AC-NAT-09)", () => {
  it("hands the rules a form made from the values and moves on", async () => {
    const t = ctx({ step: { ok: true, next: 3 } });
    const r = await runStep(t.c, 2, { activity: ["light"] });
    expect(r).toEqual({ ok: true, next: 3 });
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0]).toMatchObject({ householdId: "h1", holderId: "m1", step: 2 });
    expect(t.calls[0].get("activity")).toBe("light");
    expect(t.finishes()).toBe(1);
  });

  it("saves even when the rules refused, because a ticked consent box is a decision", async () => {
    const t = ctx({ step: { ok: false, errors: { ageYears: "Enter a valid date of birth or age" } } });
    const r = await runStep(t.c, 1, { consent: ["on"] });
    expect(r).toEqual({ ok: false, errors: { ageYears: "Enter a valid date of birth or age" } });
    expect(t.finishes()).toBe(1);
  });

  it("says so in plain words when the save itself failed, and keeps nothing of the rules' success", async () => {
    const stale = ctx({ flush: { ok: false, error: "stale" } });
    const r = await runStep(stale.c, 1, {});
    expect(r.ok).toBe(false);
    expect(r.ok ? "" : r.errors.form).toMatch(/another window/);
    const none = ctx({ flush: { ok: false, error: "no_consent" } });
    expect((await runStep(none.c, 3, {})).ok).toBe(false);
  });

  it("reports a save failure ahead of field errors", async () => {
    const t = ctx({ step: { ok: false, errors: { sex: "x" } }, flush: { ok: false, error: "save_failed" } });
    const r = await runStep(t.c, 1, {});
    expect(r.ok ? {} : r.errors).toEqual({ form: "We could not save that. Nothing was changed. Please try again." });
  });

  it("rejects a step that does not exist without calling the rules", async () => {
    const t = ctx();
    const r = await runStep(t.c, 5 as never, {});
    expect(r.ok).toBe(false);
    expect(t.calls).toHaveLength(0);
  });
});
