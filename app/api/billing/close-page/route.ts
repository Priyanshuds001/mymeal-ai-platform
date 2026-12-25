import { customerFromRequest } from "@/lib/auth/token-customer";
import { closeHomePage } from "@/lib/billing/home-page";

/**
 * Closes the family's open payment page, for the native apps, just before they cancel their plan or ask to delete their data (spec 010
 * AC-SUB-18). The home comes from the sign-in token; nothing in the request is read. CORS is open because the token, not a cookie, is the
 * only credential.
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
    const { data: home, error } = await who.client.from("households").select("id").eq("owner_id", who.userId).maybeSingle();
    if (error) return reply(500, { status: "save_failed" });
    return reply(200, { status: home ? await closeHomePage(home.id) : "closed" });
  } catch {
    return reply(500, { status: "save_failed" });
  }
}
