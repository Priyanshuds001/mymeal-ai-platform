import { createClient, type Session } from "@supabase/supabase-js";
import { clientAddress } from "@/lib/auth/client-address";
import { AskedTooSoon, CodeNotSent, SmsNotEnabled, askForCode, checkCode, codeErrorKind, sendErrorKind, type PhoneSignInDeps } from "@/lib/auth/phone-sign-in";
import { adminClient } from "@/lib/supabase/admin";
import { publicEnv } from "@/lib/supabase/env";

/**
 * AC-AUTH-01 to 05: the customer and cook apps ask for and check a mobile code here, so the request and wrong-code limits are counted on the
 * server. The body is `{ action: "send", phone }` or `{ action: "verify", phone, code }`; the cook app adds
 * `app: "cook"`. Numbers, codes and tokens are never logged.
 */
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const reply = (status: number, body: object) => Response.json(body, { status, headers: { ...CORS, "Cache-Control": "no-store" } });

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/** One per request: it holds the session Supabase opens for this caller. */
function liveDeps(): PhoneSignInDeps {
  const db = adminClient();
  const { url, publishableKey } = publicEnv();
  const auth = createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } }).auth;
  let session: Session | null = null;

  const rpc = async <T>(name: string, args: Record<string, unknown>): Promise<T> => {
    const { data, error } = await db.rpc(name, args);
    if (error) throw new Error(`${name} failed`);
    return data as T;
  };

  return {
    throttle: {
      async tryHit(key, max, windowSec) {
        const r = await rpc<{ allowed: boolean; retry_after_sec: number }>("throttle_hit", { p_key: key, p_max: max, p_window_sec: windowSec });
        return { allowed: r.allowed, retryAfterSec: r.retry_after_sec };
      },
      async count(key, windowSec) {
        const r = await rpc<{ count: number; retry_after_sec: number }>("throttle_count", { p_key: key, p_window_sec: windowSec });
        return { count: r.count, retryAfterSec: r.retry_after_sec };
      },
      async reset(key) {
        await rpc("throttle_reset", { p_key: key });
      },
    },
    provider: {
      async sendCode(phone) {
        const { error } = await auth.signInWithOtp({ phone });
        if (!error) return;
        const kind = sendErrorKind(error);
        if (kind === "off") throw new SmsNotEnabled();
        if (kind === "too_soon") throw new AskedTooSoon();
        console.error("phone sign-in: no code was sent:", error.code ?? error.status);
        throw new CodeNotSent();
      },
      // the role is not passed on: a new account is a customer unless the server has said otherwise (AC-AUTH-07)
      async verifyCode(phone, code) {
        const { data, error } = await auth.verifyOtp({ phone, token: code, type: "sms" });
        if (error) {
          const kind = codeErrorKind(error);
          if (kind === "wrong") return { ok: false };
          if (kind === "off") throw new SmsNotEnabled();
          console.error("phone sign-in: the code was not checked:", error.code ?? error.status);
          throw new Error("check failed");
        }
        if (!data.session || !data.user) return { ok: false };
        session = data.session;
        const { data: row, error: readError } = await db.from("users").select("role, active").eq("id", data.user.id).single();
        if (readError || !row) throw new Error("account read failed");
        const created = Date.now() - Date.parse(data.user.created_at) < 60_000;
        return { ok: true, user: { id: data.user.id, role: row.role, active: row.active, created } };
      },
    },
    session: {
      tokens: () => (session ? { accessToken: session.access_token, refreshToken: session.refresh_token } : null),
      async end() {
        if (!session) return;
        session = null;
        await auth.signOut({ scope: "local" });
      },
    },
  };
}

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json().catch(() => null);
    const action = (body as { action?: unknown } | null)?.action;
    const ip = clientAddress(request.headers);
    if (action === "send") return reply(200, await askForCode(liveDeps(), body, ip));
    if (action === "verify") {
      // per address too, so one caller cannot use up the wrong-code limit of number after number
      const deps = liveDeps();
      if (!(await deps.throttle.tryHit(`otp-verify-ip:${ip}`, 30, 600)).allowed) return reply(429, { status: "failed" });
      return reply(200, await checkCode(deps, body));
    }
    return reply(400, { status: "failed" });
  } catch {
    return reply(500, { status: "failed" });
  }
}
