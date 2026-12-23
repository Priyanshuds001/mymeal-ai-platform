import { customerFromRequest } from "@/lib/auth/token-customer";
import { onboardingFrom } from "@/lib/onboarding/context-from-client";
import { recheckHousehold } from "@/lib/plan-review/recheck-live";

/**
 * Spec 029: the app asks for its held meals to be checked again. Nothing is taken from the request body: the household comes from the
 * token, and the server decides what is safe. CORS is open because the token, not a cookie, is the only credential.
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
    const { householdId } = await onboardingFrom(who.client);
    return reply(200, { status: "ok", ...(await recheckHousehold(householdId)) });
  } catch {
    return reply(500, { status: "save_failed" });
  }
}
