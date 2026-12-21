import { can } from "../auth/permissions";
import type { SessionUser } from "../auth/types";

/** The admin Home page and its actions (FR-ADM-24 to 26; AC-ADM-36 to 38). Health fields are not in the data until revealed (AC-ADM-26). */
export interface HomeMember {
  id: string;
  name: string;
  age: number;
  heightCm: number;
  weightKg: number;
  consent: "given" | "needed";
  conditions: string[];
  allergies: string[];
  fasting: string[];
}

export interface HomeInput {
  householdId: string;
  name: string;
  flat?: string;
  whatsapp?: string;
  foodRules: string[];
  members: HomeMember[];
  cookByMeal: { day: string; slot: string; cookName: string }[];
}

export interface MemberHealth {
  heightCm: number;
  weightKg: number;
  bmi: number;
  conditions: string[];
  allergies: string[];
  fasting: string[];
}

export interface HomePageMember {
  id: string;
  name: string;
  age: number;
  consentLabel: "Consent given" | "Consent needed";
  /** A member without consent is not planned (AC-ADM-37). */
  planned: boolean;
  health: "hidden" | MemberHealth;
}

export interface HomePage {
  householdId: string;
  name: string;
  flat?: string;
  whatsapp?: string;
  foodRules: string[];
  members: HomePageMember[];
  cookByMeal: HomeInput["cookByMeal"];
}

const bmi = (kg: number, cm: number) => Math.round((kg / (cm / 100) ** 2) * 10) / 10;

export function homePage(h: HomeInput, revealed: boolean): HomePage {
  return {
    householdId: h.householdId,
    name: h.name,
    flat: h.flat,
    whatsapp: h.whatsapp,
    foodRules: [...h.foodRules],
    cookByMeal: h.cookByMeal.map((c) => ({ ...c })),
    members: h.members.map((m) => ({
      id: m.id,
      name: m.name,
      age: m.age,
      consentLabel: m.consent === "given" ? "Consent given" : "Consent needed",
      planned: m.consent === "given",
      health: revealed
        ? { heightCm: m.heightCm, weightKg: m.weightKg, bmi: bmi(m.weightKg, m.heightCm), conditions: [...m.conditions], allergies: [...m.allergies], fasting: [...m.fasting] }
        : "hidden",
    })),
  };
}

/** Only the customer gives consent. There is no admin path to it, for any role. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function recordConsentFor(_user: SessionUser, _profileId: string): { ok: false; error: string } {
  return { ok: false, error: "Only the customer can give consent" };
}

export type DeleteHomeResult =
  | { ok: true; effects: { service: "cancelled"; cancelFutureVisits: true }; audit: { action: "delete_home"; householdId: string; reason: string } }
  | { ok: false; error: string };

export function deleteHome(user: SessionUser, householdId: string, reason: string): DeleteHomeResult {
  if (!can(user, "view_customers")) return { ok: false, error: "You cannot delete a home" };
  const why = reason.trim();
  if (why === "") return { ok: false, error: "Give a reason" };
  return { ok: true, effects: { service: "cancelled", cancelFutureVisits: true }, audit: { action: "delete_home", householdId, reason: why } };
}

/** Built only after the privacy spec defines what must be kept (AC-ADM-38). Until then it refuses, whoever asks and whatever is typed. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function eraseHome(_user: SessionUser, _householdId: string, _homeName: string, _typed: string): { ok: false; error: string } {
  return { ok: false, error: "Erase is not available yet" };
}
