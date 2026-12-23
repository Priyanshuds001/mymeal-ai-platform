import { adminClient } from "../supabase/admin";
import { decideAccess } from "./app-access";
import { bearerToken } from "./bearer";
import { toSessionUser } from "./session-user";
import { tokenClient } from "../supabase/bearer-client";

/**
 * Who is calling a server route from a phone (spec 012, AC-NAT-08). The phone sends its sign-in token; Supabase checks it and the
 * `users` row must be an active customer. Everything the route does afterwards is for that person only: ids come from here, never from
 * the request body. Web-only (it builds a server-side client); the phone never imports it.
 */
export type TokenCustomer = { ok: true; client: ReturnType<typeof tokenClient>; userId: string } | { ok: false; status: 401 | 403 | 429 };

export async function customerFromRequest(request: Request): Promise<TokenCustomer> {
  const token = bearerToken(request.headers.get("authorization"));
  if (!token) return { ok: false, status: 401 };
  const client = tokenClient(token);
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return { ok: false, status: 401 };
  const { data: row } = await client.from("users").select("role, admin_role, active").eq("id", data.user.id).maybeSingle();
  if (!decideAccess(toSessionUser(row), "customer").allow) return { ok: false, status: 403 };
  if (!(await withinLimit(data.user.id))) return { ok: false, status: 429 };
  return { ok: true, client, userId: data.user.id };
}

/** 60 server calls a minute for one person, across these routes. A limiter that cannot be reached lets the request through. */
async function withinLimit(userId: string): Promise<boolean> {
  try {
    const { data } = await adminClient().rpc("throttle_hit", { p_key: `api:${userId}`, p_max: 60, p_window_sec: 60 });
    return (data as { allowed?: boolean } | null)?.allowed !== false;
  } catch {
    return true;
  }
}
