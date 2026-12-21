import { describe, expect, it } from "vitest";
import type { PlanDb } from "../plan-review/supabase-port";
import { SupabaseOnboardingPort } from "./supabase-port";
import type { HouseholdAnswers } from "./types";

const H = "h-1";
const ASHA = "11111111-1111-4111-8111-111111111111";
const AT = "2026-12-19T10:00:00.000Z";

type Tables = Record<string, Record<string, unknown>[]>;

const profile = (over: Record<string, unknown> = {}) => ({
  id: ASHA, name: "Asha", relation: "self", is_account_holder: true, sex: "female", birth_date: null, age_years: 34, height_cm: 160, weight_kg: 62,
  target_weight_kg: null, goal: null, pace: null, activity: null, diet: null, allergies_declared: false, conditions_declared: false, conditions: [],
  unmapped_conditions: [], medicines: [], pregnant: false, breastfeeding: false, packed_lunch: false, household_id: H, ...over,
});

function fake(tables: Tables, rpcResult: { error: { message: string } | null } = { error: null }) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const db: PlanDb = {
    rpc: async (fn, args) => (calls.push({ fn, args }), { data: 1, error: rpcResult.error }),
    select: async (table, where = {}) => ({
      data: (tables[table] ?? []).filter((r) => Object.entries(where).every(([k, v]) => (Array.isArray(v) ? v.includes(r[k] as string) : r[k] === v))),
      error: null,
    }),
    insert: async () => ({ data: [], error: null }),
  };
  return { db, calls };
}

const base = (): Tables => ({
  households: [{ id: H, answers_version: 4 }],
  health_profiles: [profile()],
  allergies: [],
  fasting_days: [],
  food_preferences: [],
  consent_records: [
    { household_id: H, profile_id: ASHA, action: "given", version: "v0", purpose: "plan_meals", created_at: AT, seq: 1 },
    { household_id: H, profile_id: ASHA, action: "withdrawn", version: "v0", purpose: "plan_meals", created_at: AT, seq: 2 },
  ],
});

describe("load", () => {
  it("builds the answers from the rows and carries the version", async () => {
    const { db } = fake(base());
    const h = await new SupabaseOnboardingPort({ db, householdId: H }).load(H);
    expect(h).toMatchObject({ id: H, version: 4 });
    expect(h!.members.map((m) => m.name)).toEqual(["Asha"]);
  });

  it("is null for a household that is not there, or not yours (row-level security hides it)", async () => {
    const { db } = fake({ ...base(), households: [] });
    expect(await new SupabaseOnboardingPort({ db, householdId: H }).load(H)).toBeNull();
  });

  it("throws when the database cannot be read, so an outage is not shown as an empty household", async () => {
    const { db } = fake(base());
    const broken: PlanDb = { ...db, select: async () => ({ data: null, error: { message: "boom" } }) };
    await expect(new SupabaseOnboardingPort({ db: broken, householdId: H }).load(H)).rejects.toThrow();
  });
});

describe("consent records", () => {
  it("reads them oldest first, for one person", async () => {
    const { db } = fake(base());
    const r = await new SupabaseOnboardingPort({ db, householdId: H }).consentRecords(H, ASHA);
    expect(r.map((x) => x.action)).toEqual(["given", "withdrawn"]);
    expect(r[0]).toMatchObject({ householdId: H, memberId: ASHA, version: "v0", purpose: "plan_meals", at: AT });
  });

  it("includes a record added earlier in the same request", async () => {
    const { db } = fake(base());
    const port = new SupabaseOnboardingPort({ db, householdId: H });
    await port.appendConsent({ householdId: H, memberId: ASHA, action: "given", version: "v1", purpose: "plan_meals", at: AT });
    expect((await port.consentRecords(H, ASHA)).map((x) => x.action)).toEqual(["given", "withdrawn", "given"]);
  });
});

describe("one write per request (AC-ONB-36)", () => {
  it("nothing is written until flush, then everything goes in one call", async () => {
    const { db, calls } = fake(base());
    const port = new SupabaseOnboardingPort({ db, householdId: H });
    const h = (await port.load(H))!;
    await port.appendConsent({ householdId: H, memberId: ASHA, action: "given", version: "v1", purpose: "plan_meals", at: AT });
    await port.save({ ...h, members: [{ ...h.members[0], weightKg: 60 }] }, { health: true });
    await port.appendChange({ householdId: H, memberId: ASHA, field: "weightKg", effect: "now", kind: "health", at: AT });
    expect(calls).toEqual([]);
    expect(await port.flush()).toEqual({ ok: true });
    expect(calls).toHaveLength(1);
    expect(calls[0].fn).toBe("save_household_answers");
    expect(calls[0].args).toMatchObject({
      p_household: H,
      p_expected_version: 4,
      p_changes: [{ profile_id: ASHA, field: "weightKg", effect: "now", kind: "health" }],
      p_consent: [{ profile_id: ASHA, action: "given", version: "v1" }],
    });
    expect((calls[0].args.p_answers as { members: { weightKg: number }[] }).members[0].weightKg).toBe(60);
  });

  it("a later load in the same request sees the pending save", async () => {
    const { db } = fake(base());
    const port = new SupabaseOnboardingPort({ db, householdId: H });
    const h = (await port.load(H))!;
    await port.save({ ...h, members: [{ ...h.members[0], name: "Asha K" }] }, { health: false });
    expect((await port.load(H))!.members[0].name).toBe("Asha K");
  });

  it("a consent change alone writes the current answers with it", async () => {
    const { db, calls } = fake(base());
    const port = new SupabaseOnboardingPort({ db, householdId: H });
    await port.load(H);
    await port.appendConsent({ householdId: H, memberId: ASHA, action: "given", version: "v1", purpose: "plan_meals", at: AT });
    expect(await port.flush()).toEqual({ ok: true });
    expect(calls).toHaveLength(1);
    expect((calls[0].args.p_answers as { members: unknown[] }).members).toHaveLength(1);
  });

  it("with nothing pending, flush makes no call", async () => {
    const { db, calls } = fake(base());
    const port = new SupabaseOnboardingPort({ db, householdId: H });
    await port.load(H);
    expect(await port.flush()).toEqual({ ok: true });
    expect(calls).toEqual([]);
  });

  it("flushing twice does not write twice", async () => {
    const { db, calls } = fake(base());
    const port = new SupabaseOnboardingPort({ db, householdId: H });
    const h = (await port.load(H))!;
    await port.save(h as HouseholdAnswers, { health: false });
    await port.flush();
    await port.flush();
    expect(calls).toHaveLength(1);
  });

  it("never sends consent as part of the answers", async () => {
    const { db, calls } = fake(base());
    const port = new SupabaseOnboardingPort({ db, householdId: H });
    const h = (await port.load(H))!;
    await port.save({ ...h, members: [{ ...h.members[0], consentGiven: true }] }, { health: false });
    await port.flush();
    expect(JSON.stringify(calls[0].args.p_answers)).not.toContain("consentGiven");
  });
});

describe("refusals", () => {
  const run = async (message: string) => {
    const { db } = fake(base(), { error: { message } });
    const port = new SupabaseOnboardingPort({ db, householdId: H });
    const h = (await port.load(H))!;
    await port.save(h, { health: false });
    return port.flush();
  };

  it("an older copy is 'stale'", async () => {
    expect(await run("these answers were changed somewhere else; please reload and try again")).toEqual({ ok: false, error: "stale" });
  });

  it("health details without consent are 'no_consent'", async () => {
    expect(await run("consent is needed before health details are saved")).toEqual({ ok: false, error: "no_consent" });
  });

  it("anything else is 'save_failed' and the raw text is never passed on", async () => {
    const r = await run('duplicate key value violates unique constraint "x" (secret detail)');
    expect(r).toEqual({ ok: false, error: "save_failed" });
    expect(JSON.stringify(r)).not.toContain("secret");
  });

  it("a failed flush keeps nothing pending, so a retry does not resend stale data", async () => {
    const { db, calls } = fake(base(), { error: { message: "boom" } });
    const port = new SupabaseOnboardingPort({ db, householdId: H });
    const h = (await port.load(H))!;
    await port.save(h, { health: false });
    await port.flush();
    await port.flush();
    expect(calls).toHaveLength(1);
  });
});
