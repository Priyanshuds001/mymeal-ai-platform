import { customerFromRequest } from "@/lib/auth/token-customer";
import { KIND_LABEL, KINDS, type BillingKind } from "@/lib/billing/plans";
import { openCheckout } from "@/lib/billing/checkout";
import { gatewayEnv } from "@/lib/billing/gateway";
import { adminClient } from "@/lib/supabase/admin";

/**
 * Start paying for a plan, for the native apps (spec 010 AC-SUB-08, 11). The phone sends its sign-in token and the plan kind, and nothing
 * else: the household comes from the token and the amount comes from the database (`begin_checkout` reads `plan_prices`). A phone that
 * names an amount is ignored because there is no field to read one from. The reply is a hosted payment page to open; the money is only
 * counted when the gateway's signed webhook says so, never from anything the phone reports.
 *
 * `{ renew: true }` instead of a kind pays for the next days of the plan the family already has (AC-SUB-25): `begin_renewal` picks the plan,
 * the price and when the page closes.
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
    let renew = false;
    try {
      const body = (await request.json()) as { kind?: unknown; renew?: unknown };
      kind = body.kind;
      renew = body.renew === true;
    } catch {
      return reply(400, { status: "bad_request" });
    }
    if (!renew && (typeof kind !== "string" || !(KINDS as readonly string[]).includes(kind))) return reply(400, { status: "bad_request" });

    // say so before anything is created: with no gateway keys nothing is charged and no pending plan is left behind
    const env = gatewayEnv();
    if (!env) return reply(503, { status: "payments_not_ready" });

    const { data: home } = await who.client.from("households").select("id").eq("owner_id", who.userId).maybeSingle();
    if (!home) return reply(200, { status: "no_household" });

    // the server key is used only for the id of this home's own payment page, which no customer may read or write
    const server = adminClient();
    const result = await openCheckout(
      {
        last: async () => {
          const { data, error } = await server.rpc("last_payment_page", { p_household: home.id }).maybeSingle<{ link_id: string; waiting: boolean }>();
          if (error) throw error;
          return data && { linkId: data.link_id, waiting: data.waiting };
        },
        begin: async () => {
          if (renew) {
            const { data, error } = await who.client.rpc("begin_renewal", { p_household: home.id }).maybeSingle<{ subscription_id: string; amount_paise: number; closes_at: string }>();
            if (error) return { ok: false, status: error.code === "23514" ? "not_available" : error.details === "paused" ? "paused" : error.code === "55000" || error.code === "P0002" ? "not_due" : "save_failed" };
            const closesAt = Math.floor(Date.parse(data?.closes_at ?? "") / 1000);
            if (!data || !Number.isInteger(data.amount_paise) || !Number.isInteger(closesAt)) return { ok: false, status: "save_failed" };
            return { ok: true, subscriptionId: data.subscription_id, amountPaise: data.amount_paise, closesAt };
          }
          const { data, error } = await who.client.rpc("begin_checkout", { p_household: home.id, p_kind: kind });
          if (error) return { ok: false, status: error.code === "23514" ? "not_available" : error.code === "23505" ? "plan_open" : "save_failed" };
          const row = Array.isArray(data) ? data[0] : data;
          if (!row?.subscription_id || !Number.isInteger(row.amount_paise)) return { ok: false, status: "save_failed" };
          return { ok: true, subscriptionId: row.subscription_id, amountPaise: row.amount_paise };
        },
        save: async (subscriptionId, linkId, amountPaise) => {
          const { data, error } = await server.rpc("save_payment_page", { p_subscription: subscriptionId, p_link: linkId, p_amount_paise: amountPaise });
          return error ? { ok: false } : { ok: true, replaced: data as string | null };
        },
      },
      env,
      renew ? "MyMeal AI plan renewal" : `MyMeal AI ${KIND_LABEL[kind as BillingKind].toLowerCase()} plan`,
    );
    return reply(result.status === "save_failed" ? 500 : 200, { ...result });
  } catch {
    return reply(500, { status: "save_failed" });
  }
}
