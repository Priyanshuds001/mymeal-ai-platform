import { customerFromRequest } from "@/lib/auth/token-customer";
import { KIND_LABEL, KINDS, type BillingKind } from "@/lib/billing/plans";
import { createPaymentLink, gatewayEnv } from "@/lib/billing/gateway";

/**
 * Start paying for a plan, for the native apps (spec 010 AC-SUB-08, 11). The phone sends its sign-in token and the plan kind, and nothing
 * else: the household comes from the token and the amount comes from the database (`begin_checkout` reads `plan_prices`). A phone that
 * names an amount is ignored because there is no field to read one from. The reply is a hosted payment page to open; the money is only
 * counted when the gateway's signed webhook says so, never from anything the phone reports.
 *
 * CORS is open because the token, not a cookie, is the only credential.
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

    let kind: unknown;
    try {
      kind = ((await request.json()) as { kind?: unknown }).kind;
    } catch {
      return reply(400, { status: "bad_request" });
    }
    if (typeof kind !== "string" || !(KINDS as readonly string[]).includes(kind)) return reply(400, { status: "bad_request" });

    // say so before anything is created: with no gateway keys nothing is charged and no pending plan is left behind
    const env = gatewayEnv();
    if (!env) return reply(503, { status: "payments_not_ready" });

    const { data: home } = await who.client.from("households").select("id").eq("owner_id", who.userId).maybeSingle();
    if (!home) return reply(200, { status: "no_household" });

    const { data, error } = await who.client.rpc("begin_checkout", { p_household: home.id, p_kind: kind });
    if (error) {
      if (error.code === "23514") return reply(200, { status: "not_available" });
      if (error.code === "23505") return reply(200, { status: "plan_open" });
      return reply(500, { status: "save_failed" });
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (!row?.subscription_id || !Number.isInteger(row.amount_paise)) return reply(500, { status: "save_failed" });

    const link = await createPaymentLink(
      { amountPaise: row.amount_paise, subscriptionId: row.subscription_id, description: `MyMeal AI ${KIND_LABEL[kind as BillingKind].toLowerCase()} plan` },
      env,
    );
    if (!link.ok) return reply(200, { status: "gateway_error" });
    return reply(200, { status: "ok", url: link.url, subscriptionId: row.subscription_id });
  } catch {
    return reply(500, { status: "save_failed" });
  }
}
