import { parseAbout, parseDay, parseFasting, parseFood, parsePerson, parseTastes, type FormLike } from "./form";
import type { OnboardingPort } from "./ports";
import { ADULT_AGE, ageOf } from "./member";
import { createOnboardingService, indiaToday } from "./service";
import { validateStep1, validateStep2, validateStep3 } from "./steps";
import type { HouseholdAnswers, MemberAnswers, StepResult } from "./types";

type Service = ReturnType<typeof createOnboardingService>;
type Errors = Record<string, string>;

export type StepOutcome = { ok: true; next: 2 | 3 | 4 | "done" } | { ok: false; errors: Errors };
export type PersonOutcome = { ok: true; memberId: string } | { ok: false; errors: Errors };

export interface SubmitDeps {
  service: Service;
  port: OnboardingPort;
  /** Today's date, YYYY-MM-DD, in the customer's time. */
  today?: () => string;
  newId?: () => string;
}

const NO_CONSENT = "We need your permission to use your health data to plan meals";
const NOT_FOUND = "We could not find your household. Please sign in again.";
/**
 * The rules name an error after what they check (`age`, `allergies`); the screen names a field after what the customer fills in
 * (`ageYears`, `allergyPicks`). Without this a refusal would be returned but never shown next to a field.
 */
const FIELD: Record<string, string> = {
  age: "ageYears",
  allergies: "allergyPicks",
  conditions: "conditionPicks",
  pregnant: "conditionPicks",
  breastfeeding: "conditionPicks",
  fasting: "fastMode",
  typedAllergies: "allergyTyped",
  typedConditions: "conditionTyped",
};
const fail = (errors: Errors) => ({
  ok: false as const,
  errors: Object.fromEntries(Object.entries(errors).map(([k, v]) => [Object.hasOwn(FIELD, k) ? FIELD[k] : k, v])),
});
/** Someone who fasts but gave no day or festival. Without this the fast would be dropped without a word (AC-ONB-45). */
function fastingGap(form: FormLike): Errors {
  if (parseFasting(form).length) return {};
  const mode = String(form.get("fastMode") ?? "");
  if (mode === "weekly") return { fastWeekdays: "Choose at least one fasting day" };
  return mode === "festival" ? { festivals: "Type at least one festival" } : {};
}
const errorsOf = (r: StepResult): Errors => (r.ok ? {} : r.errors);

/** The fields the "about you" form owns. A save replaces them from the form; it never inherits an old value for a field left empty. */
const ABOUT_KEYS = ["sex", "ageYears", "birthDate", "heightCm", "weightKg", "targetWeightKg", "goal", "pace"];
const withoutAbout = (m: MemberAnswers): MemberAnswers =>
  Object.fromEntries(Object.entries(m).filter(([k]) => !ABOUT_KEYS.includes(k))) as unknown as MemberAnswers;

/** The phone's JavaScript engine has no `crypto.randomUUID`; a row id is not a secret, so a plain random one is enough there. */
export const randomId = (): string =>
  globalThis.crypto?.randomUUID?.() ??
  "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

/**
 * What happens when a customer presses Next or Save (spec 004, part 2). The screens pass a form in and get either the next place to go
 * or one plain message per refused field. Everything is checked before anything is saved, so a refused form changes nothing
 * (consent aside: a ticked box is a decision, and it is recorded even when another field is wrong).
 */
export function createSubmit({ service, port, today = indiaToday, newId = randomId }: SubmitDeps) {
  async function hasConsent(householdId: string, memberId: string): Promise<boolean> {
    return (await port.consentRecords(householdId, memberId)).at(-1)?.action === "given";
  }

  /** Records a tick, or the withdrawal of an earlier tick when the box is now empty. */
  async function settleConsent(householdId: string, memberId: string, ticked: boolean): Promise<void> {
    const has = await hasConsent(householdId, memberId);
    if (ticked !== has) await service.setConsent(householdId, memberId, ticked);
  }

  async function holderOf(householdId: string, holderId: string) {
    const h = await port.load(householdId);
    const holder = h?.members.find((m) => m.id === holderId && m.isAccountHolder);
    return h && holder ? { h, holder } : null;
  }

  async function save(householdId: string, base: MemberAnswers, patch: Partial<MemberAnswers>): Promise<Errors | null> {
    const r = await service.saveMember(householdId, { ...patch, id: base.id, name: base.name, isAccountHolder: base.isAccountHolder, relation: base.relation });
    if (r.ok) return null;
    if (r.reason === "invalid") return r.errors;
    return r.reason === "consent_required" ? { consent: NO_CONSENT } : { form: NOT_FOUND };
  }

  return {
    /** The household as saved, with each person's consent read from the consent records (never from a form). */
    async answers(householdId: string): Promise<HouseholdAnswers | null> {
      const h = await port.load(householdId);
      if (!h) return null;
      const members = await Promise.all(h.members.map(async (m) => ({ ...m, consentGiven: await hasConsent(householdId, m.id) })));
      return { ...h, members };
    },

    /** Which step to open: the first one that is not complete, or null when all four are. */
    async resume(householdId: string): Promise<1 | 2 | 3 | 4 | null> {
      return (await service.progress(householdId)).step;
    },

    async step(householdId: string, holderId: string, step: 1 | 2 | 3 | 4, form: FormLike): Promise<StepOutcome> {
      const found = await holderOf(householdId, holderId);
      if (!found) return fail({ form: NOT_FOUND });
      const { h, holder } = found;
      const day = today();

      if (step === 1) {
        const patch = parseAbout(form);
        const ticked = form.get("consent") !== null && String(form.get("consent")).trim() !== "";
        // the "about you" fields come only from this form, so a field the customer cleared is reported, not quietly kept
        const errors = errorsOf(validateStep1({ ...withoutAbout(holder), ...patch }, day));
        if (!ticked) errors.consent = NO_CONSENT;
        if (Object.keys(errors).length) {
          if (!ticked) await settleConsent(householdId, holderId, false);
          return fail(errors);
        }
        await settleConsent(householdId, holderId, true);
        const failed = await save(householdId, holder, { ...patch, targetWeightKg: patch.targetWeightKg ?? patch.weightKg });
        return failed ? fail(failed) : { ok: true, next: 2 };
      }

      if (step === 2) {
        const { member, household } = parseDay(form);
        const merged: HouseholdAnswers = { ...h, ...household, members: h.members.map((m) => (m.id === holderId ? { ...m, ...member } : m)) };
        const errors = { ...errorsOf(validateStep2(merged)), ...fastingGap(form) };
        if (Object.keys(errors).length) return fail(errors);
        const failed = await save(householdId, holder, member);
        if (failed) return fail(failed);
        const hh = await service.saveHousehold(householdId, household);
        if (!hh.ok) return fail(hh.reason === "invalid" ? hh.errors : { form: NOT_FOUND });
        return { ok: true, next: 3 };
      }

      if (step === 3) {
        const { member, consent } = parseFood(form);
        const errors = errorsOf(validateStep3({ ...holder, ...member, consentGiven: consent }));
        if (Object.keys(errors).length) {
          if (!consent) await settleConsent(householdId, holderId, false);
          return fail(errors);
        }
        await settleConsent(householdId, holderId, true);
        const failed = await save(householdId, holder, member);
        return failed ? fail(failed) : { ok: true, next: 4 };
      }

      const hh = await service.saveHousehold(householdId, parseTastes(form));
      if (!hh.ok) return fail(hh.reason === "invalid" ? hh.errors : { form: NOT_FOUND });
      return { ok: true, next: "done" };
    },

    /** Add a person, or edit one when `memberId` is given. The account holder is edited through the four steps. */
    async person(householdId: string, form: FormLike, memberId?: string): Promise<PersonOutcome> {
      const h = await port.load(householdId);
      if (!h) return fail({ form: NOT_FOUND });
      const existing = memberId ? h.members.find((m) => m.id === memberId) : undefined;
      if (memberId && (!existing || existing.isAccountHolder)) return fail({ form: "We could not find this person" });

      const p = parsePerson(form);
      const id = existing?.id ?? newId();
      const candidate: MemberAnswers = {
        ...(existing ? withoutAbout(existing) : {}),
        ...p.member,
        id,
        name: p.name,
        isAccountHolder: false,
        relation: p.relation ?? "other",
        consentGiven: p.consent,
      };
      const errors: Errors = { ...errorsOf(validateStep1(candidate, today(), existing)), ...errorsOf(validateStep3(candidate)), ...fastingGap(form) };
      // AC-ONB-38: a typed age never goes up, and a child's rules change with age, so anyone under 18 needs a date of birth
      const age = ageOf(candidate, today());
      if (candidate.birthDate !== undefined) {
        if (errors.age) errors.birthDate = "Enter a real date of birth, as day/month/year";
        delete errors.age;
      } else if (age === null ? candidate.relation === "child" && candidate.ageYears === undefined : age < ADULT_AGE) {
        errors.birthDate = "Enter their date of birth. We need it for anyone under 18, so their age stays right";
        delete errors.age;
      }
      if (!p.name) errors.name = "Enter a name";
      if (!p.relation) errors.relation = "Choose who this is";
      if (!candidate.activity) errors.activity = "Choose how active they are";
      if (Object.keys(errors).length) {
        if (existing && !p.consent) await settleConsent(householdId, id, false);
        return fail(errors);
      }

      if (!existing) {
        const shell = await service.saveMember(householdId, { id, name: p.name, isAccountHolder: false, relation: candidate.relation });
        if (!shell.ok) return fail(shell.reason === "invalid" ? shell.errors : { form: NOT_FOUND });
      }
      await settleConsent(householdId, id, true);
      // a baby under 10 kg (AC-ONB-37) has no target weight to fill in: targets start at 10 kg
      const target = p.member.targetWeightKg ?? ((p.member.weightKg ?? 0) >= 10 ? p.member.weightKg : undefined);
      const failed = await save(householdId, candidate, { ...p.member, targetWeightKg: target, name: p.name });
      if (failed) {
        // do not leave a half-made person behind
        if (!existing) await service.removeMember(householdId, id);
        return fail(failed);
      }
      return { ok: true, memberId: id };
    },

    /** Only the fasting days of a person already in the home. Nothing else on their form is read, so nothing else can refuse it. */
    async fasting(householdId: string, form: FormLike, memberId: string): Promise<PersonOutcome> {
      const existing = (await port.load(householdId))?.members.find((m) => m.id === memberId);
      if (!existing || existing.isAccountHolder) return fail({ form: "We could not find this person" });
      const gap = fastingGap(form);
      if (Object.keys(gap).length) return fail(gap);
      const failed = await save(householdId, existing, { fasting: parseFasting(form) });
      return failed ? fail(failed) : { ok: true, memberId };
    },

    remove: (householdId: string, memberId: string) => service.removeMember(householdId, memberId),

    /** Give or withdraw consent for one person from the Household screen. */
    consent: (householdId: string, memberId: string, given: boolean) => service.setConsent(householdId, memberId, given),
  };
}
