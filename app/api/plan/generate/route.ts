import { customerFromRequest } from "@/lib/auth/token-customer";
import { parseIsoDate } from "@/lib/onboarding/dates";
import { generatePlanFor } from "@/lib/plan-review/generate-live";

/**
 * Make the signed-in customer's plan, for the native apps (spec 012, AC-NAT-08). A phone cannot hold the server key, so it asks here.
 * The phone sends its sign-in token; the token is checked with Supabase, the person must be an active customer, and then this runs the
 * same generation the web app runs. The household always comes from the token, never from the request body.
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
  try {
    const who = await customerFromRequest(request);
    if (!who.ok) return reply(who.status, { status: who.status === 401 ? "sign_in" : "forbidden" });

    const body = (await request.json().catch(() => ({}))) as { from?: unknown; until?: unknown };
    const day = (v: unknown) => (typeof v === "string" && parseIsoDate(v) ? v : undefined);
    const r = await generatePlanFor(who.client, who.userId, { from: day(body?.from), until: day(body?.until) });
    if (r.status === "saved") return reply(200, { status: r.status, planId: r.planId });
    if (r.status === "exists") return reply(200, { status: r.status, planId: r.planId });
    if (r.status === "needs_answers") return reply(200, { status: r.status, questions: r.questions });
    if (r.status === "rejected") return reply(200, { status: r.status, message: r.message });
    return reply(200, { status: r.status });
  } catch {
    return reply(500, { status: "save_failed" });
  }
}
