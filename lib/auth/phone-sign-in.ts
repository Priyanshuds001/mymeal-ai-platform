import type { CodeProvider, Throttle } from "./ports";
import { createAuthService } from "./service";
import type { App, Role } from "./types";

/**
 * Mobile-code sign-in for the customer and cook apps, as the server answers it. The limits of AC-AUTH-04 and 05 are kept here, on the
 * server. Signing in from the cook app never gives the cook role: a new number is a customer until the team approves its application
 * (AC-CKR-13), so that app lets customers in to apply. The database decides what each may see.
 */

/** The provider throws this when Supabase has no SMS provider switched on, so the app can say so instead of "failed". */
export class SmsNotEnabled extends Error {}

/** The provider throws this when the text was not sent: the gateway refused it, or the project's own limit is used up. */
export class CodeNotSent extends Error {}

/** The provider throws this when the same number asked again too soon. */
export class AskedTooSoon extends Error {}

/** Supabase's own wait between two texts to one number. */
const PROVIDER_WAIT_SECONDS = 60;

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
}

export interface PhoneSignInDeps {
  provider: CodeProvider;
  throttle: Throttle;
  session: {
    /** The session the provider opened when it accepted the code. */
    tokens(): SessionTokens | null;
    /** Ends that session, for an account that may not use this app. */
    end(): Promise<void>;
  };
}

export type AskReply =
  | { status: "sent" | "invalid_number" | "not_enabled" | "not_sent" | "failed" }
  | { status: "too_many_requests"; retryAfterSec: number };

export type CheckReply =
  | ({ status: "ok" } & SessionTokens)
  | { status: "code_wrong" | "different_app" | "inactive" | "not_enabled" | "failed" }
  | { status: "locked"; retryAfterSec: number };

const text = (body: unknown, key: "phone" | "code"): string => {
  const v = (body as Record<string, unknown> | null)?.[key];
  return typeof v === "string" && v.length <= 32 ? v : "";
};

/** The body says which app is asking; anything but "cook" is the customer app, as older versions send nothing. */
const appOf = (body: unknown): App => ((body as { app?: unknown } | null)?.app === "cook" ? "cook" : "customer");

const failure = (error: unknown): { status: "not_enabled" | "failed" } => ({ status: error instanceof SmsNotEnabled ? "not_enabled" : "failed" });

export async function askForCode(deps: PhoneSignInDeps, body: unknown, ip: string): Promise<AskReply> {
  try {
    const r = await createAuthService(deps).requestCode(text(body, "phone"), appOf(body), ip);
    if (r.ok) return { status: "sent" };
    return r.reason === "too_many_requests" ? { status: r.reason, retryAfterSec: r.retryAfterSec } : { status: r.reason };
  } catch (error) {
    if (error instanceof AskedTooSoon) return { status: "too_many_requests", retryAfterSec: PROVIDER_WAIT_SECONDS };
    if (error instanceof CodeNotSent) return { status: "not_sent" };
    return failure(error);
  }
}

export async function checkCode(deps: PhoneSignInDeps, body: unknown): Promise<CheckReply> {
  try {
    const app = appOf(body);
    const mayEnter: Role[] = app === "cook" ? ["cook", "customer"] : ["customer"];
    const r = await createAuthService({ ...deps, mayEnter }).verifyCode(text(body, "phone"), text(body, "code"), app);
    if (r.ok) {
      const tokens = deps.session.tokens();
      return tokens ? { status: "ok", ...tokens } : { status: "failed" };
    }
    if (r.reason === "locked") return { status: r.reason, retryAfterSec: r.retryAfterSec };
    if (r.reason !== "code_wrong") await deps.session.end();
    return { status: r.reason };
  } catch (error) {
    // the provider may already have opened a session before something else failed
    await deps.session.end().catch(() => undefined);
    return failure(error);
  }
}

/**
 * Why Supabase did not send a text. Its one-a-minute rule for a number and its hourly limit for the whole project share a code, and
 * only the message tells them apart: the first says how many seconds to wait.
 */
export function sendErrorKind(error: { code?: string; status?: number; message?: string }): "off" | "too_soon" | "not_sent" {
  if (codeErrorKind(error) === "off") return "off";
  return error.code === "over_sms_send_rate_limit" && /after \d+ seconds?/i.test(error.message ?? "") ? "too_soon" : "not_sent";
}

/** "off": no SMS provider is switched on. "wrong": the code is wrong, used or expired. Anything else is a fault. */
export function codeErrorKind(error: { code?: string; status?: number }): "off" | "wrong" | "broken" {
  if (error.code === "phone_provider_disabled" || error.code === "otp_disabled") return "off";
  if (error.code === "otp_expired") return "wrong";
  return "broken";
}
