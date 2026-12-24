import { loadPlanLimits } from "@/lib/domain/load-limits";
import { customerFromRequest } from "@/lib/auth/token-customer";
import { serverOfferSwaps } from "@/lib/plan-review/live-context";
import { planContextFrom } from "@/lib/plan-review/context-from-client";
import { planDbFrom } from "@/lib/plan-review/supabase-port";
import { swapOffers } from "@/lib/plan-review/swap-offers";

/** A meal's key names every eater (37 characters each), so this leaves room for about 50 people. */
const MAX_KEY = 2000;

/**
 * The checked alternatives for one meal, for the native apps (spec 012, AC-NAT-07). Writing a swap offer needs the server key, which a
 * phone never holds, so the phone asks here with its sign-in token. The plan is the token holder's own (read under row-level security);
 * the only thing taken from the request body is which meal. Choosing an offer afterwards is done by the phone as the customer, and the
 * database re-checks it (AC-PLN-38).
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

    const body: unknown = await request.json().catch(() => null);
    const key = typeof body === "object" && body !== null && "key" in body ? (body as { key: unknown }).key : null;
    if (typeof key !== "string" || key.length === 0 || key.length > MAX_KEY) return reply(400, { status: "bad_request" });

    const wanted = typeof body === "object" && body !== null && "planId" in body ? (body as { planId: unknown }).planId : undefined;
    const planId = typeof wanted === "string" && wanted.length > 0 && wanted.length <= 64 ? wanted : undefined;
    await loadPlanLimits(who.client);
    const ctx = await planContextFrom({ db: planDbFrom(who.client), userId: who.userId, offerSwaps: serverOfferSwaps(who.userId), planId });
    const r = await swapOffers(ctx, key);
    if (r.ok) return reply(200, { status: "ok", options: r.options });
    return reply(200, { status: "refused", message: r.message });
  } catch {
    return reply(500, { status: "save_failed" });
  }
}
