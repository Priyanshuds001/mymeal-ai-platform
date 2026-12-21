import { describe, expect, it } from "vitest";
import { deleteHome, eraseHome, homePage, recordConsentFor, type HomeInput } from "./homes";
import type { SessionUser } from "../auth/types";

const as = (adminRole: SessionUser["adminRole"]): SessionUser => ({ role: "admin", adminRole, active: true });
const ops = as("operations");
const support = as("support");
const ai = as("ai_quality");

const home = (): HomeInput => ({
  householdId: "h1", name: "Kulkarni", flat: "B-204", whatsapp: "919876500001", foodRules: ["vegetarian", "no onion or garlic"],
  members: [
    { id: "p1", name: "Asha", age: 41, heightCm: 160, weightKg: 70, consent: "given", conditions: ["diabetes"], allergies: ["peanut"], fasting: ["Monday"] },
    { id: "p2", name: "Rohan", age: 9, heightCm: 130, weightKg: 28, consent: "needed", conditions: [], allergies: [], fasting: [] },
  ],
  cookByMeal: [{ day: "Monday", slot: "lunch", cookName: "Sunita" }],
});

describe("home page (AC-ADM-36)", () => {
  it("shows flat, WhatsApp, food rules, who cooks each meal and the members' names and ages", () => {
    const p = homePage(home(), false);
    expect(p.flat).toBe("B-204");
    expect(p.whatsapp).toBe("919876500001");
    expect(p.foodRules).toEqual(["vegetarian", "no onion or garlic"]);
    expect(p.cookByMeal).toEqual([{ day: "Monday", slot: "lunch", cookName: "Sunita" }]);
    expect(p.members.map((m) => [m.name, m.age])).toEqual([["Asha", 41], ["Rohan", 9]]);
  });
  it("hides every health field until revealed, in the data itself", () => {
    const text = JSON.stringify(homePage(home(), false));
    for (const secret of ["diabetes", "peanut", "weightKg", "heightCm", "bmi", "conditions", "allergies", "fasting"]) expect(text).not.toContain(secret);
    expect(homePage(home(), false).members[0].health).toBe("hidden");
  });
  it("shows height, weight, BMI, conditions, allergies and fasting once revealed", () => {
    const m = homePage(home(), true).members[0];
    expect(m.health).toEqual({ heightCm: 160, weightKg: 70, bmi: 27.3, conditions: ["diabetes"], allergies: ["peanut"], fasting: ["Monday"] });
  });
});

describe("consent (AC-ADM-37)", () => {
  it("marks a member without consent as 'Consent needed' and not planned", () => {
    const [asha, rohan] = homePage(home(), false).members;
    expect([asha.consentLabel, asha.planned]).toEqual(["Consent given", true]);
    expect([rohan.consentLabel, rohan.planned]).toEqual(["Consent needed", false]);
  });
  it("never lets an admin record consent for a customer", () => {
    for (const u of [ops, support, as("super_admin"), ai]) expect(recordConsentFor(u, "p2").ok).toBe(false);
  });
});

describe("delete home (AC-ADM-38)", () => {
  it("stops the service and cancels future visits, with a reason and an audit entry", () => {
    expect(deleteHome(ops, "h1", "Family moved away")).toEqual({
      ok: true, effects: { service: "cancelled", cancelFutureVisits: true },
      audit: { action: "delete_home", householdId: "h1", reason: "Family moved away" },
    });
  });
  it("needs the right and a reason", () => {
    expect(deleteHome(ai, "h1", "x").ok).toBe(false);
    expect(deleteHome(ops, "h1", "   ").ok).toBe(false);
  });
});

describe("erase all data is not available yet (AC-ADM-38)", () => {
  it("refuses for everyone, even with the home name typed, until the privacy spec exists", () => {
    const r = eraseHome(as("super_admin"), "h1", "Kulkarni", "Kulkarni");
    expect(r).toEqual({ ok: false, error: "Erase is not available yet" });
    expect(eraseHome(ops, "h1", "Kulkarni", "wrong").ok).toBe(false);
  });
});
