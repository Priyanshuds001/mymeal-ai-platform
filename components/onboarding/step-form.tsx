"use client";

import { useActionState, type ReactNode } from "react";
import { buttonClass, linkButtonClass } from "./fields";
import type { FormAction, FormState } from "./form-state";

/**
 * The frame every onboarding step shares: "Step n of 4", a progress bar, the form, Back and Next.
 * Answers and refusals come back through `useActionState`, so a refused form keeps what was typed (AC-ONB-33).
 */
export function StepForm({ step, title, subtitle, action, initial, submitLabel = "Next", children }: {
  step: 1 | 2 | 3 | 4;
  title: string;
  subtitle: string;
  action: FormAction;
  initial: FormState;
  submitLabel?: string;
  children: (state: FormState) => ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, initial);
  return (
    <main className="mx-auto w-full max-w-md px-4 py-6">
      <p className="text-sm text-neutral-600">Step {step} of 4</p>
      <div role="progressbar" aria-label="Onboarding progress" aria-valuenow={step} aria-valuemin={1} aria-valuemax={4} className="mt-2 h-2 rounded bg-neutral-200">
        <div className="h-2 rounded bg-emerald-700" style={{ width: `${step * 25}%` }} />
      </div>
      <h1 className="mt-4 text-2xl font-bold text-neutral-900">{title}</h1>
      <p className="mt-1 text-neutral-700">{subtitle}</p>
      <form action={formAction} noValidate className="pb-8">
        {state.errors.form ? <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-3 text-sm font-medium text-red-800">{state.errors.form}</p> : null}
        {children(state)}
        <div className="mt-8 flex gap-3">
          {step > 1 ? <a href={`/onboarding/${step - 1}`} className={linkButtonClass}>Back</a> : null}
          <button type="submit" disabled={pending} className={`${buttonClass} flex-1`}>{pending ? "Saving…" : submitLabel}</button>
        </div>
      </form>
    </main>
  );
}
