"use client";

import { useActionState } from "react";
import { buttonClass } from "@/components/onboarding/fields";
import { signIn, type SignInState } from "./actions";

const INPUT = "mt-1 block w-full rounded-lg border border-neutral-300 bg-white px-3 py-3 text-base text-neutral-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600";

export function SignInForm() {
  const [state, action, pending] = useActionState<SignInState, FormData>(signIn, {});
  return (
    <form action={action} className="mt-5">
      <label htmlFor="email" className="block text-sm font-semibold text-neutral-900">Email</label>
      <input id="email" name="email" type="email" autoComplete="username" required className={INPUT} />
      <label htmlFor="password" className="mt-4 block text-sm font-semibold text-neutral-900">Password</label>
      <input id="password" name="password" type="password" autoComplete="current-password" required className={INPUT} />
      {state.error ? <p role="alert" className="mt-4 rounded-lg bg-red-100 px-4 py-3 text-base text-red-900">{state.error}</p> : null}
      <button type="submit" className={`${buttonClass} mt-5 w-full`} disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
