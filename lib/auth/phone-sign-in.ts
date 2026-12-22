import type { CodeProvider, Throttle } from "./ports";
import { createAuthService } from "./service";

/**
 * Board 20, the customer's mobile-code sign-in, as the server answers it. The limits of AC-AUTH-04 and 05 are kept here, on the
 * server. The cook app is not served: a cook's account needs a server-set role before it exists (AC-AUTH-10).
 */

/** The provider throws this when Supabase has no SMS provider switched on, so the app can say so instead of "failed". */
export class SmsNotEnabled extends Error {}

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
  | { status: "sent" | "invalid_number" | "not_enabled" | "failed" }
  | { status: "too_many_requests"; retryAfterSec: number };

export type CheckReply =
  | ({ status: "ok" } & SessionTokens)
  | { status: "code_wrong" | "different_app" | "inactive" | "not_enabled" | "failed" }
  | { status: "locked"; retryAfterSec: number };

const text = (body: unknown, key: "phone" | "code"): string => {
  const v = (body as Record<string, unknown> | null)?.[key];
  return typeof v === "string" && v.length <= 32 ? v : "";
};

const failure = (error: unknown): { status: "not_enabled" | "failed" } => ({ status: error instanceof SmsNotEnabled ? "not_enabled" : "failed" });

export async function askForCode(deps: PhoneSignInDeps, body: unknown, ip: string): Promise<AskReply> {
  try {
    const r = await createAuthService(deps).requestCode(text(body, "phone"), "customer", ip);
    if (r.ok) return { status: "sent" };
    return r.reason === "too_many_requests" ? { status: r.reason, retryAfterSec: r.retryAfterSec } : { status: r.reason };
  } catch (error) {
    return failure(error);
  }
}

export async function checkCode(deps: PhoneSignInDeps, body: unknown): Promise<CheckReply> {
  try {
    const r = await createAuthService(deps).verifyCode(text(body, "phone"), text(body, "code"), "customer");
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

/** "off": no SMS provider is switched on. "wrong": the code is wrong, used or expired. Anything else is a fault. */
export function codeErrorKind(error: { code?: string; status?: number }): "off" | "wrong" | "broken" {
  if (error.code === "phone_provider_disabled" || error.code === "otp_disabled") return "off";
  if (error.code === "otp_expired") return "wrong";
  return "broken";
}
