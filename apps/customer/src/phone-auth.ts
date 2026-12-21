import { normalizeIndianMobile } from "@core/auth/phone";

/**
 * The two ways the design signs a customer in: a code sent to a mobile number (boards 19 and 20) and Google.
 *
 * Neither can run yet, and this file says so instead of pretending. Mobile codes need an SMS provider registered with TRAI DLT and a
 * server route in front of it, so the limits of AC-AUTH-04 and 05 (3 codes in 10 minutes, a 15 minute lock) are kept on the server and
 * cannot be skipped by calling the database straight from the phone. Google needs the OAuth client IDs. Both are "Needs from you" in
 * spec 003. Until they exist every call returns `not_enabled`, and the screens show that in plain words.
 *
 * When they do, only the bodies below change; the screens already handle every outcome.
 */
export type Outcome =
  | { ok: true }
  | { ok: false; reason: "invalid_number" | "code_wrong" | "not_enabled" }
  | { ok: false; reason: "too_many_requests" | "locked"; retryAfterSec: number };

/** Asks for a code. A number that is not an Indian mobile is refused before anything is sent (AC-AUTH-01). */
export async function requestCode(number: string): Promise<Outcome> {
  if (!normalizeIndianMobile(number)) return { ok: false, reason: "invalid_number" };
  return { ok: false, reason: "not_enabled" };
}

/** Checks the code and signs in. The first sign-in with a number creates the customer account (AC-AUTH-06). */
export async function verifyCode(number: string, code: string): Promise<Outcome> {
  if (!normalizeIndianMobile(number) || !/^\d{6}$/.test(code)) return { ok: false, reason: "code_wrong" };
  return { ok: false, reason: "not_enabled" };
}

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
    case "not_enabled":
      return what === "google"
        ? "Google sign-in is not switched on yet. Use your mobile number once codes are on."
        : "Mobile-number sign-in is not switched on yet. It starts once the SMS provider is registered.";
  }
}
