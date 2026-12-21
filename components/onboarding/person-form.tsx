"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ChoiceGroup, CheckBox, Heading, TextField, buttonClass, linkButtonClass } from "./fields";
import type { FormAction, FormState } from "./form-state";
import { ACTIVITY, AboutFields, FastingFields, FoodFields } from "./groups";

/** Add a person, or edit one: the same details as the account holder, plus a name and who they are (AC-ONB-16). */
export function PersonForm({ action, initial, editing = false }: { action: FormAction; initial: FormState; editing?: boolean }) {
  const [state, formAction, pending] = useActionState(action, initial);
  const p = { values: state.values, errors: state.errors };
  return (
    <main className="mx-auto w-full max-w-md px-4 py-6">
      <h1 className="text-2xl font-bold text-neutral-900">{editing ? "Edit person" : "Add a person"}</h1>
      <p className="mt-1 text-neutral-700">The same details we ask for you, so their meals suit them.</p>
      <p className="mt-1 text-sm text-neutral-600">Plans for children get extra safety checks.</p>
      <form action={formAction} noValidate className="pb-8">
        {state.errors.form ? <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-3 text-sm font-medium text-red-800">{state.errors.form}</p> : null}
        <TextField {...p} name="name" label="Name" />
        <ChoiceGroup
          {...p}
          name="relation"
          kind="radio"
          legend="Who is this"
          options={[{ value: "spouse", label: "Partner" }, { value: "child", label: "Child" }, { value: "parent", label: "Parent" }, { value: "other", label: "Other" }]}
        />
        <AboutFields {...p} youOrThem="them" />
        <ChoiceGroup {...p} name="activity" kind="radio" legend="How active" options={ACTIVITY} />
        <Heading>Food and health</Heading>
        <FoodFields {...p} offerFlags />
        <CheckBox {...p} name="packedLunch" label="Packed lunch on school or work days" hint="We plan a tiffin for them." />
        <Heading>Fasting</Heading>
        <FastingFields {...p} who="they" />
        <CheckBox
          {...p}
          name="consent"
          label="Use their health data to plan meals"
          hint="You are agreeing for this person. You can export or delete their data any time."
        />
        <div className="mt-8 flex gap-3">
          <Link href="/household" className={linkButtonClass}>Cancel</Link>
          <button type="submit" disabled={pending} className={`${buttonClass} flex-1`}>{pending ? "Saving…" : "Save person"}</button>
        </div>
      </form>
    </main>
  );
}
