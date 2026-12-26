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
const CHILD = { name: "Aarav", relation: "child", sex: "male", birthDate: "2018-05-10", heightCm: "128", weightKg: "26", goal: "healthy_growth", activity: "light", diet: "vegetarian", allergyNone: "on", conditionPicks: "None", consent: "on" };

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
    // AC-ONB-45: a fast with no day or festival is refused, not dropped without a word
    expect(await submit.step("h1", "asha", 2, fd({ ...STEP2, fastMode: "weekly" }))).toEqual({ ok: false, errors: { fastWeekdays: "Choose at least one fasting day" } });
    expect(await submit.step("h1", "asha", 2, fd({ ...STEP2, fastMode: "festival" }))).toEqual({ ok: false, errors: { festivals: "Type at least one festival" } });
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
    expect(m).toMatchObject({ name: "Aarav", relation: "child", isAccountHolder: false, goal: "healthy_growth", birthDate: "2018-05-10" });
    expect(port.consents.at(-1)).toMatchObject({ memberId: "p1", action: "given" });
  });

  it("AC-ONB-37 adds a 9 kg baby, with no target weight filled in; an older child of 9 kg is refused", async () => {
    const r = await submit.person("h1", fd({ ...CHILD, birthDate: "2025-10-01", weightKg: "9" }));
    expect(r).toEqual({ ok: true, memberId: "p1" });
    const m = (await port.load("h1"))!.members.find((x) => x.id === "p1")!;
    expect(m.weightKg).toBe(9);
    expect(m.targetWeightKg).toBeUndefined();
    expect(await submit.person("h1", fd({ ...CHILD, birthDate: "2023-10-01", weightKg: "9" }))).toMatchObject({ ok: false, errors: { weightKg: expect.any(String) } });
  });

  describe("a child saved earlier", () => {
    const put = async (over: object) => {
      const h = (await port.load("h1"))!;
      await port.save({ ...h, members: [...h.members, { id: "kid", name: "Aarav", isAccountHolder: false, relation: "child", sex: "male", heightCm: 84, weightKg: 9.5, goal: "healthy_growth", activity: "light",
        diet: "vegetarian", allergiesDeclared: true, allergies: [], conditionsDeclared: true, conditions: [], ...over }] }, { health: true });
      await submit.consent("h1", "kid", true);
    };
    const kid = async () => (await port.load("h1"))!.members.find((x) => x.id === "kid")!;

    it("AC-ONB-37 can get a new allergy after turning 2 under 10 kg, but not another low weight", async () => {
      await put({ birthDate: "2023-10-01" });
      const form = { ...CHILD, birthDate: "2023-10-01", heightCm: "84", weightKg: "9.5", allergyNone: "", allergyPicks: "Peanuts" };
      expect(await submit.person("h1", fd(form), "kid")).toEqual({ ok: true, memberId: "kid" });
      expect((await kid()).allergies).toMatchObject([{ allergen: "peanut" }]);
      expect((await kid()).weightKg).toBe(9.5);
      expect(await submit.person("h1", fd({ ...form, weightKg: "9" }), "kid")).toMatchObject({ ok: false, errors: { weightKg: expect.any(String) } });
    });

    it("AC-ONB-38 can have fasting days saved with only an age, and nothing else changes", async () => {
      await put({ ageYears: 9, weightKg: 26 });
      const before = await kid();
      expect(await submit.fasting("h1", fd({ fastMode: "weekly", fastWeekdays: "0", fastType: "upvas_food", name: "Other", weightKg: "3" }), "kid")).toEqual({ ok: true, memberId: "kid" });
      expect(await kid()).toEqual({ ...before, fasting: [{ kind: "weekday", weekday: 0, type: "upvas_food" }] });
      expect(await submit.fasting("h1", fd({ fastMode: "none" }), "kid")).toMatchObject({ ok: true });
      expect((await kid()).fasting).toEqual([]);
    });

    it("fasting needs consent and a person of this home who is not the account holder", async () => {
      await put({ ageYears: 9, weightKg: 26 });
      await submit.consent("h1", "kid", false);
      expect(await submit.fasting("h1", fd({ fastMode: "weekly", fastWeekdays: "0" }), "kid")).toMatchObject({ ok: false, errors: { consent: expect.any(String) } });
      expect(await submit.fasting("h1", fd({ fastMode: "none" }), "asha")).toMatchObject({ ok: false });
      expect(await submit.fasting("h1", fd({ fastMode: "none" }), "nobody")).toMatchObject({ ok: false });
    });
  });

  describe("AC-ONB-38 date of birth", () => {
    const adult = { ...CHILD, relation: "spouse", goal: "maintain", birthDate: "" };
    const saved = async (id = "p1") => (await port.load("h1"))!.members.find((x) => x.id === id)!;

    it("asks for it when a child has only an age, or neither, and adds nobody", async () => {
      for (const ageYears of ["8", "1", "17", ""]) {
        const r = await submit.person("h1", fd({ ...CHILD, birthDate: "", ageYears }));
        expect(r).toEqual({ ok: false, errors: { birthDate: expect.stringContaining("under 18") } });
      }
      expect((await port.load("h1"))!.members).toHaveLength(1);
    });
    it("asks for it for anyone under 18, whoever they are", async () => {
      expect(await submit.person("h1", fd({ ...CHILD, relation: "other", birthDate: "", ageYears: "15" }))).toMatchObject({ ok: false, errors: { birthDate: expect.any(String) } });
    });
    it("lets an adult give only an age, and still needs one of the two", async () => {
      expect(await submit.person("h1", fd({ ...adult, ageYears: "18" }))).toMatchObject({ ok: true });
      const r = await submit.person("h1", fd(adult));
      expect(r).toMatchObject({ ok: false, errors: { ageYears: expect.any(String) } });
      expect((r as { errors: object }).errors).not.toHaveProperty("birthDate");
    });
    it("takes day/month/year, and refuses a date that is not real or is in the future", async () => {
      expect(await submit.person("h1", fd({ ...CHILD, birthDate: "10/5/2018" }))).toMatchObject({ ok: true });
      expect((await saved()).birthDate).toBe("2018-05-10");
      for (const birthDate of ["31/02/2018", "2030-01-01", "10/05/18", "soon"]) {
        expect(await submit.person("h1", fd({ ...CHILD, birthDate }))).toEqual({ ok: false, errors: { birthDate: expect.stringContaining("real date") } });
      }
    });
    it("the date replaces a typed age, and a different typed age replaces the date", async () => {
      await submit.person("h1", fd({ ...adult, ageYears: "30" }));
      await submit.person("h1", fd({ ...adult, ageYears: "30", birthDate: "1990-01-15" }), "p1");
      expect(await saved()).toMatchObject({ birthDate: "1990-01-15" });
      expect((await saved()).ageYears).toBeUndefined();
      await submit.person("h1", fd({ ...adult, ageYears: "36" }), "p1");
      expect((await saved()).birthDate).toBe("1990-01-15");
      await submit.person("h1", fd({ ...adult, ageYears: "40" }), "p1");
      expect((await saved()).ageYears).toBe(40);
      expect((await saved()).birthDate).toBeUndefined();
    });
    it("the account holder's own steps keep a saved date when the age still agrees", async () => {
      await submit.step("h1", "asha", 1, fd(STEP1));
      const h = (await port.load("h1"))!;
      await port.save({ ...h, members: h.members.map((m) => ({ ...m, ageYears: undefined, birthDate: "1992-03-01" })) }, { health: true });
      await submit.step("h1", "asha", 1, fd(STEP1));
      expect(await saved("asha")).toMatchObject({ birthDate: "1992-03-01" });
      await submit.step("h1", "asha", 1, fd({ ...STEP1, ageYears: "40" }));
      expect((await saved("asha")).ageYears).toBe(40);
      expect((await saved("asha")).birthDate).toBeUndefined();
    });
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
