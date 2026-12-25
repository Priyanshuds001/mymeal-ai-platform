import { affectsTargets, changedFields } from "./changes";
import { ageFromBirthDate } from "./member";
import type { OnboardingPort } from "./ports";
import { checkFlags, checkHouseholdShape, checkMemberShape } from "./shape";
import { toHouseholdDraft } from "./to-household-draft";
import { firstIncompleteStep, validateStep1, validateStep2, validateStep3, validateStep4 } from "./steps";
import type { HouseholdAnswers, MemberAnswers } from "./types";

/** Version of the consent text the customer ticked. The wording is a placeholder until the user supplies it (spec 004). */
export const CONSENT_VERSION = "v0-placeholder";

/** The four fields a person always has; saving only these carries no health data (AC-ONB-08). */
const SHELL_KEYS = new Set(["id", "name", "isAccountHolder", "relation"]);

export type MemberInput = Pick<MemberAnswers, "id" | "name" | "isAccountHolder" | "relation"> & Partial<MemberAnswers>;
export type HouseholdPatch = Partial<Pick<HouseholdAnswers, "mealsWanted" | "visitWindows" | "cuisines" | "dislikes" | "spice" | "oil" | "weeklyBudgetInr" | "equipment">>;

export type SaveMemberResult =
  | { ok: true; applyNow: boolean; recalcTargets: boolean }
  | { ok: false; reason: "consent_required" | "not_found" }
  | { ok: false; reason: "invalid"; errors: Record<string, string> };

export interface Progress {
  step: 1 | 2 | 3 | 4 | null;
  canCreatePlan: boolean;
  /** Members other than the account holder who are left out of the plan until their details are complete. */
  needsDetails: string[];
  consentNeeded: string[];
}

export interface OnboardingDeps {
  port: OnboardingPort;
  now?: () => Date;
  /** Today's date, YYYY-MM-DD, in the customer's time. */
  today?: () => string;
}

/** Which fields a validation error key depends on, so a partial save is only refused for what it touched. */
const TOUCHED_BY: Record<string, string[]> = {
  sex: ["sex"],
  age: ["birthDate", "ageYears"],
  heightCm: ["heightCm"],
  weightKg: ["weightKg"],
  targetWeightKg: ["targetWeightKg"],
  goal: ["goal", "birthDate", "ageYears"],
  pace: ["pace", "goal"],
};

/** Today in India (IST), YYYY-MM-DD. UTC would give yesterday between midnight and 5:30 am. */
export function indiaToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

const defined = <T extends object>(o: T): Partial<T> => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

export function createOnboardingService({ port, now = () => new Date(), today = indiaToday }: OnboardingDeps) {
  /** Consent is read from the append-only records, never from the answers a caller sends. */
  async function consented(householdId: string, memberId: string): Promise<boolean> {
    const records = await port.consentRecords(householdId, memberId);
    return records.at(-1)?.action === "given";
  }

  async function withConsent(h: HouseholdAnswers): Promise<HouseholdAnswers> {
    const members = await Promise.all(h.members.map(async (m) => ({ ...m, consentGiven: await consented(h.id, m.id) })));
    return { ...h, members };
  }

  return {
    async setConsent(householdId: string, memberId: string, given: boolean) {
      const h = await port.load(householdId);
      if (!h || !h.members.some((m) => m.id === memberId)) return { ok: false as const, reason: "not_found" as const };
      await port.appendConsent({ householdId, memberId, action: given ? "given" : "withdrawn", version: CONSENT_VERSION, purpose: "plan_meals", at: now().toISOString() });
      return { ok: true as const };
    },

    async saveMember(householdId: string, input: MemberInput): Promise<SaveMemberResult> {
      const h = await port.load(householdId);
      if (!h) return { ok: false, reason: "not_found" };
      const shape = checkMemberShape(input);
      if (Object.keys(shape).length) return { ok: false, reason: "invalid", errors: shape };
      const provided = defined(input);
      const providedKeys = new Set(Object.keys(provided));
      const hasHealth = [...providedKeys].some((k) => !SHELL_KEYS.has(k) && k !== "consentGiven");
      const consent = await consented(householdId, input.id);
      if (hasHealth && !consent) return { ok: false, reason: "consent_required" };

      const existing = h.members.find((m) => m.id === input.id);
      if (existing && existing.isAccountHolder !== input.isAccountHolder) {
        return { ok: false, reason: "invalid", errors: { isAccountHolder: "The account holder cannot be changed here" } };
      }
      const { consentGiven: _ignored, ...rest } = provided;
      void _ignored;
      const merged: MemberAnswers = { ...existing, ...rest, consentGiven: consent } as MemberAnswers;
      // a person has a date of birth or a typed age, never both (AC-ONB-38). A typed age that agrees with the saved date keeps the date.
      if (rest.birthDate !== undefined) delete merged.ageYears;
      else if (rest.ageYears !== undefined && existing?.birthDate !== undefined) {
        if (ageFromBirthDate(existing.birthDate, today()) === rest.ageYears) delete merged.ageYears;
        else delete merged.birthDate;
      }

      if (hasHealth) {
        const errors: Record<string, string> = {};
        const step1 = validateStep1(merged, today(), existing);
        if (!step1.ok) {
          for (const [key, message] of Object.entries(step1.errors)) {
            if ((TOUCHED_BY[key] ?? [key]).some((f) => providedKeys.has(f))) errors[key] = message;
          }
        }
        Object.assign(errors, checkFlags(merged, today()));
        if (Object.keys(errors).length) return { ok: false, reason: "invalid", errors };
      }

      const diff = changedFields(existing ?? {}, merged);
      const at = now().toISOString();
      const members = existing ? h.members.map((m) => (m.id === input.id ? merged : m)) : [...h.members, merged];
      // consent is never stored with the answers: it is read from the append-only records every time
      const { consentGiven: _stale, ...stored } = merged;
      void _stale;
      const storedMembers = members.map((m) => (m === merged ? (stored as MemberAnswers) : m));
      await port.save({ ...h, members: storedMembers }, { health: hasHealth });
      for (const d of diff) await port.appendChange({ householdId, memberId: input.id, field: d.field, effect: d.effect, kind: d.kind, at });
      return { ok: true, applyNow: diff.some((d) => d.effect === "now"), recalcTargets: diff.some((d) => affectsTargets(d.field)) };
    },

    async saveHousehold(householdId: string, patch: HouseholdPatch) {
      const h = await port.load(householdId);
      if (!h) return { ok: false as const, reason: "not_found" as const };
      const shape = checkHouseholdShape(patch);
      if (Object.keys(shape).length) return { ok: false as const, reason: "invalid" as const, errors: shape };
      const clean = defined(patch);
      const merged: HouseholdAnswers = { ...h, ...clean };
      const errors: Record<string, string> = {};
      const keys = new Set(Object.keys(clean));
      const s2 = validateStep2(merged);
      const s4 = validateStep4(merged);
      for (const r of [s2, s4]) if (!r.ok) for (const [k, v] of Object.entries(r.errors)) if (keys.has(k)) errors[k] = v;
      if (Object.keys(errors).length) return { ok: false as const, reason: "invalid" as const, errors };
      await port.save(merged, { health: false });
      return { ok: true as const };
    },

    async removeMember(householdId: string, memberId: string) {
      const h = await port.load(householdId);
      const member = h?.members.find((m) => m.id === memberId);
      if (!h || !member) return { ok: false as const, reason: "not_found" as const };
      if (member.isAccountHolder) return { ok: false as const, reason: "cannot_remove_holder" as const };
      await port.save({ ...h, members: h.members.filter((m) => m.id !== memberId) }, { health: true });
      // the person is gone, so their consent goes too; the same id can never inherit it
      if (await consented(householdId, memberId)) {
        await port.appendConsent({ householdId, memberId, action: "withdrawn", version: CONSENT_VERSION, purpose: "plan_meals", at: now().toISOString() });
      }
      await port.appendChange({ householdId, memberId, field: "member_removed", effect: "now", kind: "health", at: now().toISOString() });
      return { ok: true as const };
    },

    /** What the planner reads: consent comes from the records, so a withdrawn person carries no health data. */
    async buildDraft(householdId: string, planStart: string) {
      const loaded = await port.load(householdId);
      if (!loaded) return null;
      return toHouseholdDraft(await withConsent(loaded), today(), planStart);
    },

    async progress(householdId: string): Promise<Progress> {
      const loaded = await port.load(householdId);
      if (!loaded) return { step: 1, canCreatePlan: false, needsDetails: [], consentNeeded: [] };
      const h = await withConsent(loaded);
      const day = today();
      const step = firstIncompleteStep(h, day);
      const others = h.members.filter((m) => !m.isAccountHolder);
      return {
        step,
        canCreatePlan: step === null,
        needsDetails: others.filter((m) => !validateStep1(m, day).ok || !validateStep3(m).ok).map((m) => m.id),
        consentNeeded: h.members.filter((m) => m.consentGiven !== true).map((m) => m.id),
      };
    },
  };
}
