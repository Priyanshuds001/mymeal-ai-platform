import type { Values } from "@/lib/onboarding/values";

/** What a screen shows: the answers so far and one plain message per refused field (`form` is for problems with the whole form). */
export interface FormState {
  values: Values;
  errors: Record<string, string>;
}

/** A server action in the shape `useActionState` expects. */
export type FormAction = (prev: FormState, form: FormData) => Promise<FormState>;
