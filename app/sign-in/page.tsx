import { notFound } from "next/navigation";
import { devSignInAllowed } from "@/lib/auth/session-user";
import { SignInForm } from "./sign-in-form";

/** Development sign-in (AC-PLN-42). In production, or without DEV_SIGN_IN=1, this page does not exist. */
export const metadata = { title: "Sign in" };

export default function Page() {
  if (!devSignInAllowed(process.env)) notFound();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-emerald-50 px-4 py-10">
      <div className="w-full max-w-sm">
        <p className="text-center text-lg font-bold tracking-tight text-emerald-800">MyMeal AI</p>
        <div className="mt-4 rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm">
          <h1 className="text-2xl font-bold text-neutral-900">Sign in</h1>
          <p className="mt-1 text-base text-neutral-600">Welcome back. Your week of meals is waiting.</p>
          <SignInForm />
        </div>
        <p className="mt-4 rounded-lg bg-amber-100 px-4 py-2 text-center text-sm text-amber-900">
          Development sign-in. Mobile-code sign-in comes when the SMS provider is registered.
        </p>
      </div>
    </main>
  );
}
