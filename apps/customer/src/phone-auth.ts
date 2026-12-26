import { normalizeIndianMobile } from "@core/auth/phone";
import { askPhoneRoute, outcomeFromReply, tokensFromReply, type Outcome } from "@core/auth/phone-reply";
import { supabase } from "./supabase";

/**
 * Signing in with a code sent to a mobile number (boards 19 and 20). Codes go through the server, which keeps the limits of
 * AC-AUTH-04 and 05 (3 codes in 10 minutes, a 15 minute lock). Google is in google-auth.ts.
 */
function ask(body: Record<string, string>): Promise<unknown> {
  const base = process.env.EXPO_PUBLIC_API_URL;
  return askPhoneRoute(__DEV__ || base?.startsWith("https://") ? base : undefined, body);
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
  const tokens = tokensFromReply(reply);
  if (!tokens) return { ok: false, reason: "failed" };
  const { error } = await supabase.auth.setSession(tokens);
  return error ? { ok: false, reason: "failed" } : { ok: true };
}
