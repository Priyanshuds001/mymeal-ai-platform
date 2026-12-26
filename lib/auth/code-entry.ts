import { normalizeIndianMobile } from "./phone";

/** Board 20: six boxes for the code (AC-AUTH-03) and the wait before "Resend code" works again.
 * Supabase sends one number at most one text a minute, so a shorter wait would offer a resend that is refused. */
export const CODE_LENGTH = 6;
export const RESEND_SECONDS = 60;

/** What a code box row accepts: digits only, at most six. */
export const codeDigits = (raw: string): string => raw.replace(/\D/g, "").slice(0, CODE_LENGTH);

/** "Resend code in 0:24"; null once the wait is over, so the screen shows only the "Resend code" link. */
export function resendLabel(secondsLeft: number): string | null {
  if (secondsLeft <= 0) return null;
  const s = Math.floor(secondsLeft);
  return `Resend code in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The number as typed in the design's field: ten digits in two groups of five, with a pasted +91, 91 or 0 dropped. */
export function displayNumber(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.length > 10 && d.startsWith("91")) d = d.slice(2);
  else if (d.length > 10 && d.startsWith("0")) d = d.slice(1);
  d = d.slice(0, 10);
  return d.length > 5 ? `${d.slice(0, 5)} ${d.slice(5)}` : d;
}

/** Sign in is enabled only for a valid Indian mobile number (AC-AUTH-01) and a full code. */
export const canSignIn = (number: string, code: string): boolean => normalizeIndianMobile(number) !== null && codeDigits(code).length === CODE_LENGTH;
