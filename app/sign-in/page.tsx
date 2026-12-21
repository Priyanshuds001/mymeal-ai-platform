import { notFound } from "next/navigation";
import { devSignInAllowed } from "@/lib/auth/session-user";
import { SignInForm } from "./sign-in-form";

/** Development sign-in (AC-PLN-42). In production, or without DEV_SIGN_IN=1, this page does not exist. */
export default function Page() {
  if (!devSignInAllowed(process.env)) notFound();
  return (
    <main className="mx-auto max-w-sm px-4 py-10">
      <p className="rounded-lg bg-amber-100 px-4 py-2 text-sm text-amber-900">Development sign-in. Mobile-code sign-in comes when the SMS provider is registered.</p>
      <h1 className="mt-4 text-2xl font-bold text-neutral-900">Sign in</h1>
      <SignInForm />
    </main>
  );
}
