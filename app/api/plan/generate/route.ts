import { decideAccess } from "@/lib/auth/app-access";
import { bearerToken } from "@/lib/auth/bearer";
import { toSessionUser } from "@/lib/auth/session-user";
import { generatePlanFor } from "@/lib/plan-review/generate-live";
import { tokenClient } from "@/lib/supabase/bearer-client";

/**
 * Make the signed-in customer's plan, for the native apps (spec 012, AC-NAT-08). A phone cannot hold the server key, so it asks here.
 * The phone sends its sign-in token; this checks the token with Supabase, checks the person is an active customer, and then runs the same
 * generation the web app runs. The household always comes from the token, never from the request body.
 *
 * CORS is open because the token, not a cookie, is the only credential, so another site cannot ride on someone's session.
 */
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

const reply = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: { ...CORS, "Cache-Control": "no-store" } });

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(request: Request) {
  const token = bearerToken(request.headers.get("authorization"));
  if (!token) return reply(401, { status: "sign_in" });

  try {
    const client = tokenClient(token);
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) return reply(401, { status: "sign_in" });
    const { data: row } = await client.from("users").select("role, admin_role, active").eq("id", data.user.id).maybeSingle();
    if (!decideAccess(toSessionUser(row), "customer").allow) return reply(403, { status: "forbidden" });

    const r = await generatePlanFor(client, data.user.id);
    if (r.status === "saved") return reply(200, { status: r.status, planId: r.planId });
    if (r.status === "exists") return reply(200, { status: r.status, planId: r.planId });
    if (r.status === "rejected") return reply(200, { status: r.status, message: r.message });
    return reply(200, { status: r.status });
  } catch {
    return reply(500, { status: "save_failed" });
  }
}
