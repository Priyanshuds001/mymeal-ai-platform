"use client";

import { CheckBox } from "./fields";
import type { FormAction, FormState } from "./form-state";
import { AboutFields } from "./groups";
import { StepForm } from "./step-form";

/** Step 1 of 4: about you. Consent is asked here, before any health detail is saved (AC-ONB-08). */
export function AboutStep({ action, initial }: { action: FormAction; initial: FormState }) {
  return (
    <StepForm step={1} title="Tell us about you" subtitle="We use this to work out your daily targets." action={action} initial={initial}>
      {({ values, errors }) => (
        <>
          <AboutFields values={values} errors={errors} />
          <CheckBox
            name="consent"
            label="Use my health data to plan meals"
            hint="Needed before we can save these details. You can export or delete it any time."
            values={values}
            errors={errors}
          />
        </>
      )}
    </StepForm>
  );
}
