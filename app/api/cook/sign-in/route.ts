import { createHash } from "node:crypto";
import { clientAddress } from "@/lib/auth/client-address";
import { cookSignIn, type CookSignInPort, type PinCheck } from "@/lib/auth/cook-sign-in";
import { adminClient } from "@/lib/supabase/admin";

/**
 * AC-COOK-08: the cook app's name-and-PIN sign-in. Checking a PIN needs the server key, which a phone never holds. The reply holds a
 * one-time token; the phone swaps it for its own session, and everything after that is under row-level security.
 */
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const reply = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: { ...CORS, "Cache-Control": "no-store" } });

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

function livePort(): CookSignInPort {
  const db = adminClient();
  return {
    async allow(address, phone) {
      const { data, error } = await db.rpc("throttle_hit", { p_key: `cook-pin:${address}`, p_max: 20, p_window_sec: 600 });
      if (error) throw new Error("throttle failed");
      if ((data as { allowed?: boolean } | null)?.allowed === false) return false;
      // a cook's own phone still gets in while strangers fill the shared limit; its key is checked here, never taken on trust
      if (phone) {
        const known = await db.from("cook_phones").select("user_id").eq("token_hash", createHash("sha256").update(phone).digest("hex")).maybeSingle();
        if (known.data) return true;
      }
      // and a ceiling for everyone together, against guesses spread over many addresses
      const all = await db.rpc("throttle_hit", { p_key: "cook-pin:all", p_max: 200, p_window_sec: 600 });
      if (all.error) throw new Error("throttle failed");
      return (all.data as { allowed?: boolean } | null)?.allowed !== false;
    },
    async checkPin(name, pin, phone): Promise<PinCheck> {
      const { data, error } = await db.rpc("verify_cook_sign_in", { p_name: name, p_pin: pin, p_phone: phone });
      if (error || !data) throw new Error("pin check failed");
      const r = data as { ok: boolean; user_id?: string; reason?: "wrong" | "locked" | "admin_reset" | "inactive"; known_phone?: boolean };
      return r.ok && r.user_id ? { ok: true, userId: r.user_id, knownPhone: r.known_phone } : { ok: false, reason: r.reason ?? "wrong" };
    },
    async rememberPhone(userId) {
      const { data, error } = await db.rpc("remember_cook_phone", { p_user: userId });
      if (error) console.error("cook sign-in: the phone was not remembered:", error.message);
      return error ? null : (data as string);
    },
    async makeToken(userId) {
      const { data: found, error: readError } = await db.auth.admin.getUserById(userId);
      if (readError) console.error("cook sign-in: the account could not be read:", readError.message);
      const email = found.user?.email;
      if (!email) return null;
      // makes the token only; no email is sent
      const { data, error } = await db.auth.admin.generateLink({ type: "magiclink", email });
      if (error) console.error("cook sign-in: no token was made:", error.message);
      return error ? null : (data.properties?.hashed_token ?? null);
    },
  };
}

export async function POST(request: Request) {
  try {
    const address = clientAddress(request.headers);
    const result = await cookSignIn(livePort(), await request.json().catch(() => null), address);
    return reply(result.status === "bad_request" ? 400 : 200, result);
  } catch {
    return reply(500, { status: "save_failed" });
  }
}
