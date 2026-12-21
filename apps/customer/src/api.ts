import { supabase } from "./supabase";

export type MakePlanResult = { status: "saved" | "exists" | "needs_input" | "already_running" | "engine_unavailable" | "rejected" | "save_failed" | "sign_in" | "forbidden"; message?: string; planId?: string };

/**
 * AC-NAT-08: making a plan needs the server key, which a phone never holds, so the app asks the server with its own sign-in token.
 * The household comes from the token on the server, never from anything sent here. Over a development network plain http is allowed;
 * a production build must use https.
 */
export async function makePlanOnServer(): Promise<MakePlanResult> {
  const base = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "");
  if (!base || (!__DEV__ && !base.startsWith("https://"))) return { status: "save_failed" };
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { status: "sign_in" };
  try {
    const res = await fetch(`${base}/api/plan/generate`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: "{}" });
    const body = (await res.json()) as MakePlanResult;
    return body && typeof body.status === "string" ? body : { status: "save_failed" };
  } catch {
    return { status: "save_failed" };
  }
}
