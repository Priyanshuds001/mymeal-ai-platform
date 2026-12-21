import { beforeEach, describe, expect, it } from "vitest";
import { child, holder, household, TODAY } from "./fixtures";
import { createOnboardingService, CONSENT_VERSION } from "./service";
import { MemoryOnboardingPort } from "./test-helpers";

let port: MemoryOnboardingPort;
let svc: ReturnType<typeof createOnboardingService>;
const NOW = new Date("2026-12-20T10:00:00Z");
const SHELL = { id: "asha", name: "Asha", isAccountHolder: true, relation: "self" as const };

beforeEach(async () => {
  port = new MemoryOnboardingPort();
  svc = createOnboardingService({ port, now: () => NOW, today: () => TODAY });
  await port.save(household([]), { health: false });
});

describe("consent comes first (AC-ONB-08, 09, 10)", () => {
  it("refuses health data for a person who has not consented, and writes nothing", async () => {
    const r = await svc.saveMember("h1", holder({ consentGiven: false }));
    expect(r).toEqual({ ok: false, reason: "consent_required" });
    expect(port.healthWrites).toBe(0);
  });

  it("a name and relation alone can be saved without consent", async () => {
    const r = await svc.saveMember("h1", SHELL);
    expect(r.ok).toBe(true);
    expect(port.healthWrites).toBe(0);
  });

  it("giving consent records its version, purpose and time, and then health data is accepted", async () => {
    await svc.saveMember("h1", SHELL);
    await svc.setConsent("h1", "asha", true);
    expect(port.consents).toEqual([
      { householdId: "h1", memberId: "asha", action: "given", version: CONSENT_VERSION, purpose: "plan_meals", at: NOW.toISOString() },
    ]);
    expect((await svc.saveMember("h1", holder())).ok).toBe(true);
    expect(port.healthWrites).toBe(1);
  });

  it("withdrawing adds a row and leaves the old one alone; the person is then unplanned", async () => {
    await svc.saveMember("h1", SHELL);
    await svc.setConsent("h1", "asha", true);
    await svc.saveMember("h1", holder());
    await svc.setConsent("h1", "asha", false);
    expect(port.consents.map((c) => c.action)).toEqual(["given", "withdrawn"]);
    const p = await svc.progress("h1");
    expect(p.consentNeeded).toEqual(["asha"]);
    expect(p.canCreatePlan).toBe(false);
  });
});

describe("saving members (AC-ONB-16, 17, 20, 26, 27)", () => {
  beforeEach(async () => {
    await svc.saveMember("h1", SHELL);
    await svc.setConsent("h1", "asha", true);
  });

  it("refuses a weight-loss goal for a child", async () => {
    await svc.saveMember("h1", { id: "aarav", name: "Aarav", isAccountHolder: false, relation: "child" });
    await svc.setConsent("h1", "aarav", true);
    const r = await svc.saveMember("h1", child({ goal: "lose", pace: "gentle" }));
    expect(r).toMatchObject({ ok: false, reason: "invalid" });
    expect((r as { errors: Record<string, string> }).errors).toHaveProperty("goal");
  });

  it("logs which fields changed, without values, and says whether the change applies at once", async () => {
    await svc.saveMember("h1", holder());
    port.changes.length = 0;
    const r = await svc.saveMember("h1", holder({ weightKg: 66, allergies: [{ allergen: "milk", severity: "mild" }] }));
    expect(r).toMatchObject({ ok: true, applyNow: true, recalcTargets: true });
    expect(port.changes.map((c) => c.field).sort()).toEqual(["allergies", "weightKg"]);
    expect(port.changes.every((c) => c.memberId === "asha" && c.at === NOW.toISOString())).toBe(true);
    expect(JSON.stringify(port.changes)).not.toMatch(/66|milk/);
  });

  it("a change that is not health-critical applies from the next plan", async () => {
    await svc.saveMember("h1", holder());
    const r = await svc.saveMember("h1", holder({ weightKg: 66 }));
    expect(r).toMatchObject({ ok: true, applyNow: false, recalcTargets: true });
  });

  it("saving the same answers again changes and logs nothing", async () => {
    await svc.saveMember("h1", holder());
    port.changes.length = 0;
    expect(await svc.saveMember("h1", holder())).toMatchObject({ ok: true, applyNow: false, recalcTargets: false });
    expect(port.changes).toEqual([]);
  });
});

describe("removing a member (AC-ONB-16, 21)", () => {
  beforeEach(async () => {
    for (const m of [holder(), child()]) {
      await svc.saveMember("h1", { id: m.id, name: m.name, isAccountHolder: m.isAccountHolder, relation: m.relation });
      await svc.setConsent("h1", m.id, true);
      await svc.saveMember("h1", m);
    }
  });

  it("the account holder cannot be removed", async () => {
    expect(await svc.removeMember("h1", "asha")).toEqual({ ok: false, reason: "cannot_remove_holder" });
  });

  it("another member can, and the removal is logged for re-planning", async () => {
    expect(await svc.removeMember("h1", "aarav")).toEqual({ ok: true });
    expect((await port.load("h1"))!.members.map((m) => m.id)).toEqual(["asha"]);
    expect(port.changes.at(-1)).toMatchObject({ memberId: "aarav", field: "member_removed", effect: "now" });
  });

  it("an unknown member is not found", async () => {
    expect(await svc.removeMember("h1", "nobody")).toEqual({ ok: false, reason: "not_found" });
  });
});

describe("progress and resume (AC-ONB-06, 07)", () => {
  it("reports the first incomplete step, then none once everything is answered", async () => {
    await svc.saveMember("h1", SHELL);
    expect((await svc.progress("h1")).step).toBe(1);
    await svc.setConsent("h1", "asha", true);
    await svc.saveMember("h1", holder());
    await svc.saveHousehold("h1", { mealsWanted: ["lunch"], visitWindows: ["morning"], cuisines: ["north_indian"] });
    const p = await svc.progress("h1");
    expect(p.step).toBeNull();
    expect(p.canCreatePlan).toBe(true);
  });

  it("lists members with missing details as needing details, and still allows the plan", async () => {
    for (const m of [holder(), child({ heightCm: undefined })]) {
      await svc.saveMember("h1", { id: m.id, name: m.name, isAccountHolder: m.isAccountHolder, relation: m.relation });
      await svc.setConsent("h1", m.id, true);
      await svc.saveMember("h1", m);
    }
    await svc.saveHousehold("h1", { mealsWanted: ["lunch"], visitWindows: ["morning"], cuisines: ["north_indian"] });
    const p = await svc.progress("h1");
    expect(p.needsDetails).toEqual(["aarav"]);
    expect(p.canCreatePlan).toBe(true);
  });
});

describe("review hardening", () => {
  beforeEach(async () => {
    await svc.saveMember("h1", SHELL);
    await svc.setConsent("h1", "asha", true);
  });

  it("does not store consentGiven, so a stale flag can never be read back", async () => {
    await svc.saveMember("h1", holder());
    expect((await port.load("h1"))!.members[0]).not.toHaveProperty("consentGiven");
  });

  it("buildDraft reads consent from the records: a withdrawn person carries no health data", async () => {
    await svc.saveMember("h1", holder());
    expect((await svc.buildDraft("h1", "2026-12-21"))!.members[0]).toHaveProperty("heightCm", 165);
    await svc.setConsent("h1", "asha", false);
    expect((await svc.buildDraft("h1", "2026-12-21"))!.members[0]).not.toHaveProperty("heightCm");
  });

  it("refuses unknown fields, including __proto__ from JSON", async () => {
    const r1 = await svc.saveMember("h1", { ...SHELL, extra: 1 } as never);
    expect(r1).toMatchObject({ ok: false, reason: "invalid" });
    const r2 = await svc.saveMember("h1", JSON.parse('{"id":"asha","name":"A","isAccountHolder":true,"relation":"self","__proto__":{"x":1}}'));
    expect(r2).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("refuses an allergen that is not a known tag, and a bad severity", async () => {
    const r1 = await svc.saveMember("h1", holder({ allergies: [{ allergen: "Peanuts", severity: "severe" }] }));
    expect(r1).toMatchObject({ ok: false, reason: "invalid" });
    const r2 = await svc.saveMember("h1", holder({ allergies: [{ allergen: "peanut", severity: "huge" as never }] }));
    expect(r2).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("refuses wrong types for lists and fasting", async () => {
    expect(await svc.saveMember("h1", holder({ fasting: "monday" as never }))).toMatchObject({ ok: false, reason: "invalid" });
    expect(await svc.saveMember("h1", holder({ fasting: [null as never] }))).toMatchObject({ ok: false, reason: "invalid" });
    expect(await svc.saveMember("h1", holder({ conditions: "diabetes" as never }))).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("refuses pregnancy for a male or a child", async () => {
    expect(await svc.saveMember("h1", holder({ sex: "male", pregnant: true }))).toMatchObject({ ok: false, reason: "invalid" });
    expect(await svc.saveMember("h1", holder({ breastfeeding: true, birthDate: "2018-01-01", goal: "healthy_growth", pace: undefined }))).toMatchObject({ ok: false });
  });

  it("cannot change who the account holder is through saveMember", async () => {
    await svc.saveMember("h1", holder());
    expect(await svc.saveMember("h1", { ...SHELL, isAccountHolder: false })).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("saveHousehold refuses unknown keys such as members, and bad types", async () => {
    expect(await svc.saveHousehold("h1", { members: [] } as never)).toMatchObject({ ok: false, reason: "invalid" });
    expect(await svc.saveHousehold("h1", { cuisines: "north_indian" } as never)).toMatchObject({ ok: false, reason: "invalid" });
    expect(await svc.saveHousehold("h1", { mealsWanted: ["brunch"] } as never)).toMatchObject({ ok: false, reason: "invalid" });
    expect((await port.load("h1"))!.members).toHaveLength(1);
  });

  it("removing a member withdraws their consent so the same id cannot inherit it", async () => {
    await svc.saveMember("h1", { id: "aarav", name: "Aarav", isAccountHolder: false, relation: "child" });
    await svc.setConsent("h1", "aarav", true);
    await svc.removeMember("h1", "aarav");
    expect(port.consents.filter((c) => c.memberId === "aarav").map((c) => c.action)).toEqual(["given", "withdrawn"]);
  });
});
