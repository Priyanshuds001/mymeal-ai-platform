import { normalizeIndianMobile } from "@core/auth/phone";
import { outcomeFromReply, type Outcome } from "@core/auth/phone-reply";
import { supabase } from "./supabase";

export type { Outcome };

/**
 * The two ways the design signs a customer in: a code sent to a mobile number (boards 19 and 20) and Google.
 *
 * Mobile codes go through the server, which keeps the limits of AC-AUTH-04 and 05 (3 codes in 10 minutes, a 15 minute lock). Until an
 * SMS provider registered with TRAI DLT is switched on in Supabase, it answers `not_enabled`. Google needs the OAuth client IDs and
 * answers `not_enabled` until they exist.
 */
async function ask(body: Record<string, string>): Promise<unknown> {
  const base = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "");
  if (!base || (!__DEV__ && !base.startsWith("https://"))) return null;
  try {
    const res = await fetch(`${base}/api/auth/phone`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return await res.json();
  } catch {
    return null;
  }
}

/** Asks for a code. A number that is not an Indian mobile is refused before anything is sent (AC-AUTH-01). */
export async function requestCode(number: string): Promise<Outcome> {
  const phone = normalizeIndianMobile(number);
  if (!phone) return { ok: false, reason: "invalid_number" };
  return outcomeFromReply(await ask({ action: "send", phone }));
}

/** Checks the code and signs in. The first sign-in with a number creates the customer account (AC-AUTH-06). */
export async function verifyCode(number: string, code: string): Promise<Outcome> {
  const phone = normalizeIndianMobile(number);
  if (!phone || !/^\d{6}$/.test(code)) return { ok: false, reason: "code_wrong" };
  const reply = await ask({ action: "verify", phone, code });
  const outcome = outcomeFromReply(reply);
  if (!outcome.ok) return outcome;
  const { accessToken, refreshToken } = reply as { accessToken?: string; refreshToken?: string };
  if (!accessToken || !refreshToken) return { ok: false, reason: "failed" };
  const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
  return error ? { ok: false, reason: "failed" } : { ok: true };
}

/** True once Google sign-in is built with the app's own client IDs. Until then its button is not shown. */
export const GOOGLE_READY: boolean = false;

export async function continueWithGoogle(): Promise<Outcome> {
  return { ok: false, reason: "not_enabled" };
}

const minutes = (sec: number) => `${Math.max(1, Math.ceil(sec / 60))} minute${sec > 60 ? "s" : ""}`;

/** The line shown under the form for a refused attempt. Never says whether a number has an account (AC-AUTH-02). */
export function outcomeMessage(o: Extract<Outcome, { ok: false }>, what: "code" | "google" = "code"): string {
  switch (o.reason) {
    case "invalid_number":
      return "Enter a 10-digit mobile number that starts with 6, 7, 8 or 9.";
    case "code_wrong":
      return "That code is wrong or expired. Ask for a new one.";
    case "too_many_requests":
      return `Too many codes asked for. Try again in ${minutes(o.retryAfterSec)}.`;
    case "locked":
      return `Too many wrong codes. Try again in ${minutes(o.retryAfterSec)}.`;
    case "different_app":
      return "This number is registered for a different app.";
    case "inactive":
      return "This account is switched off. Ask the MyMeal team.";
    case "failed":
      return "That did not work. Check your internet and try again.";
    case "not_enabled":
      return what === "google"
        ? "Google sign-in is not switched on yet. Use your mobile number once codes are on."
        : "Mobile-number sign-in is not switched on yet. It starts once the SMS provider is registered.";
  }
}
