import type { OnboardingContext } from "./context-from-client";
import { saveRefusal } from "./context-from-client";
import { dayMonthYear } from "./dates";
import { formLikeFrom } from "./form-like";
import { personSpec } from "./form-spec";
import { personValues, type Values } from "./values";

/**
 * Opening and saving the add-or-edit-a-person form for the native apps (spec 012, boards "Add a person, 1 of 2" and "2 of 2"). It does what
 * the web's `savePerson` action and edit page do, without cookies, redirects or `FormData`: an existing person fills the form from what is
 * saved, and Save hands the rules a form and always saves.
 */
export type PersonContext = Pick<OnboardingContext, "householdId" | "today" | "finish"> & {
  submit: Pick<OnboardingContext["submit"], "answers" | "person" | "fasting">;
};

export interface LoadedPerson {
  values: Values;
  errors: Record<string, string>;
}

/** A new person starts empty. An existing person must belong to this household and must not be the account holder (who uses the four steps). */
export async function loadPerson(ctx: PersonContext, memberId: string | undefined): Promise<LoadedPerson> {
  if (!memberId) return { values: {}, errors: {} };
  const h = await ctx.submit.answers(ctx.householdId);
  const member = h?.members.find((m) => m.id === memberId && !m.isAccountHolder);
  if (!h || !member) throw new Error("onboarding_unavailable");
  const values = personValues(member, h, member.consentGiven === true, ctx.today());
  // the apps have a plain text box for the date, so it reads the way people write it
  if (values.birthDate) values.birthDate = values.birthDate.map(dayMonthYear);
  return { values, errors: {} };
}

export type PersonResult = { ok: true; memberId: string } | { ok: false; errors: Record<string, string> };

export async function runPerson(ctx: PersonContext, memberId: string | undefined, values: Values): Promise<PersonResult> {
  const r = await ctx.submit.person(ctx.householdId, formLikeFrom(values), memberId);
  // saved either way: a ticked consent box is a decision even when another field is refused
  const saved = await ctx.finish();
  if (!saved.ok) return { ok: false, errors: { form: saveRefusal(saved) } };
  return r.ok ? { ok: true, memberId: r.memberId } : { ok: false, errors: r.errors };
}

/** Saves only the fasting days, for the Fasting screen. */
export async function runFasting(ctx: PersonContext, memberId: string, values: Values): Promise<PersonResult> {
  const r = await ctx.submit.fasting(ctx.householdId, formLikeFrom(values), memberId);
  const saved = await ctx.finish();
  if (!saved.ok) return { ok: false, errors: { form: saveRefusal(saved) } };
  return r.ok ? { ok: true, memberId: r.memberId } : { ok: false, errors: r.errors };
}

/** The first of the two steps that has a refused field; a message that belongs to no field stays on the last step, where Save was pressed. */
export function partOfErrors(errors: Record<string, string>): 1 | 2 {
  const one = new Set(personSpec(1).fields.map((f) => f.name));
  return Object.keys(errors).some((k) => one.has(k)) ? 1 : 2;
}
