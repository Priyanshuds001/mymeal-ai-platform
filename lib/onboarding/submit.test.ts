import { beforeEach, describe, expect, it } from "vitest";
import { MemoryOnboardingPort } from "./test-helpers";
import { createOnboardingService } from "./service";
import { createSubmit } from "./submit";
import { TODAY } from "./fixtures";

function fd(entries: Record<string, string | string[]>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) for (const x of Array.isArray(v) ? v : [v]) f.append(k, x);
  return f;
}

const STEP1 = { sex: "female", ageYears: "34", heightCm: "165", weightKg: "68", targetWeightKg: "62", goal: "lose", pace: "steady", consent: "on" };
const STEP2 = { activity: "moderate", mealsWanted: ["breakfast", "dinner"], visitWindows: ["morning"], fastMode: "none" };
const STEP3 = { diet: "vegetarian", allergyPicks: "Peanuts", conditionPicks: "None", consent: "on" };
const STEP4 = { cuisines: ["North Indian"], spice: "medium", oil: "low", weeklyBudgetInr: "" };
const CHILD = { name: "Aarav", relation: "child", sex: "male", ageYears: "8", heightCm: "128", weightKg: "26", goal: "healthy_growth", activity: "light", diet: "vegetarian", allergyNone: "on", conditionPicks: "None", consent: "on" };

let port: MemoryOnboardingPort;
let submit: ReturnType<typeof createSubmit>;
let n = 0;

beforeEach(async () => {
  port = new MemoryOnboardingPort();
  await port.save({ id: "h1", mealsWanted: [], visitWindows: [], cuisines: [], members: [{ id: "asha", name: "Asha", isAccountHolder: true, relation: "self" }] }, { health: false });
  const service = createOnboardingService({ port, today: () => TODAY, now: () => new Date("2026-12-20T10:00:00Z") });
  n = 0;
  submit = createSubmit({ service, port, today: () => TODAY, newId: () => `p${++n}` });
});

describe("the four steps", () => {
  it("step 1 without the consent tick saves no health data (AC-ONB-08)", async () => {
    const r = await submit.step("h1", "asha", 1, fd({ ...STEP1, consent: "" }));
    expect(r).toEqual({ ok: false, errors: { consent: expect.any(String) } });
    expect(port.healthWrites).toBe(0);
    expect(port.consents).toHaveLength(0);
  });

  it("step 1 with consent saves the answers and opens step 2", async () => {
    const r = await submit.step("h1", "asha", 1, fd(STEP1));
    expect(r).toEqual({ ok: true, next: 2 });
    expect(port.consents.at(-1)).toMatchObject({ memberId: "asha", action: "given" });
    const saved = (await port.load("h1"))!.members[0];
    expect(saved).toMatchObject({ sex: "female", heightCm: 165, weightKg: 68, goal: "lose", pace: "steady", ageYears: 34 });
  });

  it("every refusal is filed under a field the screen has, so it is shown next to it (AC-ONB-33)", async () => {
    const FIELDS = {
      1: ["sex", "ageYears", "heightCm", "weightKg", "targetWeightKg", "goal", "pace", "consent"],
      2: ["activity", "mealsWanted", "visitWindows", "fastMode"],
      3: ["diet", "allergyPicks", "conditionPicks", "consent"],
      4: ["cuisines", "weeklyBudgetInr"],
    } as const;
    await submit.step("h1", "asha", 1, fd(STEP1));
    for (const step of [1, 2, 3, 4] as const) {
      const r = await submit.step("h1", "asha", step, fd({}));
      expect(r.ok).toBe(false);
      if (!r.ok) for (const key of Object.keys(r.errors)) expect(FIELDS[step], `step ${step}: ${key}`).toContain(key);
    }
    const r1 = await submit.step("h1", "asha", 1, fd({ consent: "on" }));
    expect(r1).toMatchObject({ ok: false, errors: { ageYears: expect.any(String) } });
  });

  it("step 1 names the field that is wrong and saves nothing (AC-ONB-01)", async () => {
    const r = await submit.step("h1", "asha", 1, fd({ ...STEP1, heightCm: "20" }));
    expect(r).toMatchObject({ ok: false, errors: { heightCm: expect.stringContaining("50 and 250") } });
    expect((await port.load("h1"))!.members[0].heightCm).toBeUndefined();
  });

  it("step 1 refuses a weight loss goal for a child account holder only through the rules (age 15)", async () => {
    const r = await submit.step("h1", "asha", 1, fd({ ...STEP1, ageYears: "15" }));
    expect(r.ok).toBe(false);
  });

  it("step 2 needs activity, a meal and a visit window (AC-ONB-03)", async () => {
    await submit.step("h1", "asha", 1, fd(STEP1));
    const r = await submit.step("h1", "asha", 2, fd({ fastMode: "none" }));
    expect(r).toMatchObject({ ok: false, errors: { activity: expect.any(String), mealsWanted: expect.any(String), visitWindows: expect.any(String) } });
  });

  it("step 2 saves a weekly fast on the person and the meals on the household", async () => {
    await submit.step("h1", "asha", 1, fd(STEP1));
    const r = await submit.step("h1", "asha", 2, fd({ ...STEP2, fastMode: "weekly", fastWeekdays: "3", fastType: "fruits_milk" }));
    expect(r).toEqual({ ok: true, next: 3 });
    const h = (await port.load("h1"))!;
    expect(h.mealsWanted).toEqual(["breakfast", "dinner"]);
    expect(h.members[0].fasting).toEqual([{ kind: "weekday", weekday: 3, type: "fruits_milk" }]);
  });

  it("step 3 needs an answer to the allergy question, 'none' counts (AC-ONB-04)", async () => {
    await submit.step("h1", "asha", 1, fd(STEP1));
    const r = await submit.step("h1", "asha", 3, fd({ diet: "vegetarian", conditionPicks: "None", consent: "on" }));
    expect(r).toMatchObject({ ok: false, errors: { allergyPicks: expect.any(String) } });
    const ok = await submit.step("h1", "asha", 3, fd({ diet: "vegetarian", allergyNone: "on", conditionPicks: "None", consent: "on" }));
    expect(ok).toEqual({ ok: true, next: 4 });
  });

  it("step 3 keeps a typed allergy as text for an admin to map (AC-ONB-13)", async () => {
    await submit.step("h1", "asha", 1, fd(STEP1));
    await submit.step("h1", "asha", 3, fd({ ...STEP3, allergyTyped: "kiwi" }));
    const m = (await port.load("h1"))!.members[0];
    expect(m.typedAllergies).toEqual(["kiwi"]);
    expect(m.allergies).toEqual([{ allergen: "peanut", severity: "moderate" }]);
  });

  it("unticking consent on step 3 withdraws it and says why", async () => {
    await submit.step("h1", "asha", 1, fd(STEP1));
    const r = await submit.step("h1", "asha", 3, fd({ ...STEP3, consent: "" }));
    expect(r).toMatchObject({ ok: false, errors: { consent: expect.any(String) } });
    expect(port.consents.at(-1)).toMatchObject({ memberId: "asha", action: "withdrawn" });
  });

  it("step 4 needs a cuisine and then finishes onboarding (AC-ONB-05)", async () => {
    const bad = await submit.step("h1", "asha", 4, fd({ spice: "mild" }));
    expect(bad).toMatchObject({ ok: false, errors: { cuisines: expect.any(String) } });
    const ok = await submit.step("h1", "asha", 4, fd(STEP4));
    expect(ok).toEqual({ ok: true, next: "done" });
    expect((await port.load("h1"))!.cuisines).toEqual(["North Indian"]);
  });

  it("returning later reopens the first incomplete step (AC-ONB-06)", async () => {
    expect(await submit.resume("h1")).toBe(1);
    await submit.step("h1", "asha", 1, fd(STEP1));
    expect(await submit.resume("h1")).toBe(2);
    await submit.step("h1", "asha", 2, fd(STEP2));
    await submit.step("h1", "asha", 3, fd(STEP3));
    expect(await submit.resume("h1")).toBe(4);
    await submit.step("h1", "asha", 4, fd(STEP4));
    expect(await submit.resume("h1")).toBeNull();
  });

  it("answers() reads consent from the records, not from what was saved", async () => {
    expect((await submit.answers("h1"))!.members[0].consentGiven).toBe(false);
    await submit.step("h1", "asha", 1, fd(STEP1));
    expect((await submit.answers("h1"))!.members[0].consentGiven).toBe(true);
    await submit.consent("h1", "asha", false);
    expect((await submit.answers("h1"))!.members[0].consentGiven).toBe(false);
    expect(await submit.answers("nope")).toBeNull();
  });

  it("an unknown household is reported, not created", async () => {
    const r = await submit.step("nope", "asha", 1, fd(STEP1));
    expect(r).toMatchObject({ ok: false, errors: { form: expect.any(String) } });
  });
});

describe("add or edit a person", () => {
  it("adds a child with the same details as the account holder (AC-ONB-16)", async () => {
    const r = await submit.person("h1", fd(CHILD));
    expect(r).toEqual({ ok: true, memberId: "p1" });
    const m = (await port.load("h1"))!.members.find((x) => x.id === "p1")!;
    expect(m).toMatchObject({ name: "Aarav", relation: "child", isAccountHolder: false, goal: "healthy_growth", ageYears: 8 });
    expect(port.consents.at(-1)).toMatchObject({ memberId: "p1", action: "given" });
  });

  it("AC-ONB-37 adds a 9 kg baby, with no target weight filled in; an older child of 9 kg is refused", async () => {
    const r = await submit.person("h1", fd({ ...CHILD, ageYears: "1", weightKg: "9" }));
    expect(r).toEqual({ ok: true, memberId: "p1" });
    const m = (await port.load("h1"))!.members.find((x) => x.id === "p1")!;
    expect(m.weightKg).toBe(9);
    expect(m.targetWeightKg).toBeUndefined();
    expect(await submit.person("h1", fd({ ...CHILD, ageYears: "3", weightKg: "9" }))).toMatchObject({ ok: false, errors: { weightKg: expect.any(String) } });
  });

  it("needs a name and a relation", async () => {
    const r = await submit.person("h1", fd({ ...CHILD, name: " ", relation: "self" }));
    expect(r).toMatchObject({ ok: false, errors: { name: expect.any(String), relation: expect.any(String) } });
    expect((await port.load("h1"))!.members).toHaveLength(1);
  });

  it("refuses a weight loss goal for a child and adds nobody (AC-ONB-17)", async () => {
    const r = await submit.person("h1", fd({ ...CHILD, goal: "lose", pace: "gentle" }));
    expect(r).toMatchObject({ ok: false, errors: { goal: expect.any(String) } });
    expect((await port.load("h1"))!.members).toHaveLength(1);
  });

  it("without the consent tick nothing is added", async () => {
    const r = await submit.person("h1", fd({ ...CHILD, consent: "" }));
    expect(r).toMatchObject({ ok: false, errors: { consent: expect.any(String) } });
    expect((await port.load("h1"))!.members).toHaveLength(1);
    expect(port.healthWrites).toBe(0);
  });

  it("edits an existing person without making a second one", async () => {
    await submit.person("h1", fd(CHILD));
    const r = await submit.person("h1", fd({ ...CHILD, weightKg: "27" }), "p1");
    expect(r).toEqual({ ok: true, memberId: "p1" });
    const members = (await port.load("h1"))!.members;
    expect(members).toHaveLength(2);
    expect(members.find((m) => m.id === "p1")!.weightKg).toBe(27);
  });

  it("removes a person but never the account holder (AC-ONB-16, 21)", async () => {
    await submit.person("h1", fd(CHILD));
    expect(await submit.remove("h1", "asha")).toMatchObject({ ok: false });
    expect(await submit.remove("h1", "p1")).toEqual({ ok: true });
    expect((await port.load("h1"))!.members.map((m) => m.id)).toEqual(["asha"]);
  });
});

describe("consent on the Household screen", () => {
  it("withdraws and gives consent again, one record each (AC-ONB-09, 10)", async () => {
    await submit.step("h1", "asha", 1, fd(STEP1));
    expect(await submit.consent("h1", "asha", false)).toEqual({ ok: true });
    expect(await submit.consent("h1", "asha", true)).toEqual({ ok: true });
    expect(port.consents.map((c) => c.action)).toEqual(["given", "withdrawn", "given"]);
  });
});
