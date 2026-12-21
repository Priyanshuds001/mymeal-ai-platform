"use server";

import { redirect } from "next/navigation";
import { devSignInAllowed } from "@/lib/auth/session-user";
import { userClient } from "@/lib/supabase/server";

/**
 * Development sign-in only (AC-PLN-42): email and password, until the SMS provider is registered. It refuses in production and
 * without DEV_SIGN_IN=1. The answer never says whether the email or the password was wrong.
 */
export type SignInState = { error?: string };

export async function signIn(_prev: SignInState, form: FormData): Promise<SignInState> {
  if (!devSignInAllowed(process.env)) return { error: "Sign-in is not available." };
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };
  const db = await userClient();
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) return { error: "That email and password did not work." };
  redirect("/plan");
}

export async function signOut(): Promise<void> {
  const db = await userClient();
  await db.auth.signOut();
  redirect("/sign-in");
}
