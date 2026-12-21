import { customerFromRequest } from "@/lib/auth/token-customer";
import { sampleIngredients } from "@/lib/domain/sample-ingredients";
import { daysBetween, parseIsoDate } from "@/lib/onboarding/dates";
import { indiaToday } from "@/lib/plan-review/cutoff";
import { createSupabasePlanStore, planDbFrom } from "@/lib/plan-review/supabase-port";
import { adminClient } from "@/lib/supabase/admin";
import { proposeForItem, type SwapDeps } from "@/lib/groceries/swap-route";
import type { SwapMeal } from "@/lib/groceries/swap";

/**
 * A safe swap for one unavailable grocery item, for the native apps (spec 011 AC-UNA-01, 02, 04). The phone sends its sign-in token and
 * the item id and nothing else. The item must be the caller's own and marked unavailable (read as the caller, under the database's own
 * checks); only then does the server read the week's meals and everyone's health details with its own key, run the safety check, and
 * store the proposal. Health details never leave the server: the reply carries the replacement's name, quantity and the check sentence.
 * Using the swap is a separate call the phone makes as the customer (`apply_grocery_swap`), and the database re-checks the household's
 * health details again at that moment.
 *
 * Not yet done here: changing the plan's meals when a swap is used (spec 011 AC-UNA-03's second half), which is a plan change through 006.
 */
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

const reply = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: { ...CORS, "Cache-Control": "no-store" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(request: Request) {
  try {
    const who = await customerFromRequest(request);
    if (!who.ok) return reply(who.status, { status: who.status === 401 ? "sign_in" : "forbidden" });

    const body: unknown = await request.json().catch(() => null);
    const itemId = typeof body === "object" && body !== null && "itemId" in body ? (body as { itemId: unknown }).itemId : null;
    if (typeof itemId !== "string" || !UUID.test(itemId)) return reply(400, { status: "bad_request" });

    const { data: home } = await who.client.from("households").select("id").eq("owner_id", who.userId).maybeSingle();
    if (!home) return reply(200, { status: "not_found" });

    const deps: SwapDeps = {
      ingredients: sampleIngredients,
      async unavailableItem(id) {
        const { data, error } = await who.client.rpc("my_grocery", { p_household: home.id });
        if (error || !Array.isArray(data)) throw new Error("grocery_unavailable");
        const row = (data as { item_id: string; ingredient_id: string; state: string }[]).find((r) => r.item_id === id && r.state === "unavailable");
        return row ? { ingredientId: row.ingredient_id } : null;
      },
      async remainingMeals(id) {
        const admin = adminClient();
        const { data: item } = await admin.from("grocery_items").select("list_id, ingredient_id").eq("id", id).maybeSingle();
        if (!item) return null;
        const { data: list } = await admin.from("grocery_lists").select("plan_id").eq("id", item.list_id).maybeSingle();
        if (!list) return null;
        const store = createSupabasePlanStore({ db: planDbFrom(admin), ingredients: sampleIngredients, actorId: who.userId });
        const loaded = await store.load(list.plan_id);
        if (!loaded) return null;
        const { plan } = loaded;
        const start = parseIsoDate(plan.startDate);
        const today = parseIsoDate(indiaToday(new Date()));
        if (!start || !today) return null;
        const todayDay = daysBetween(start, today);
        const out: SwapMeal[] = [];
        for (const m of plan.meals) {
          if (m.day < todayDay || m.skip || !m.lines.some((l) => l.ingredientId === item.ingredient_id)) continue;
          const eaters = plan.people
            .filter((p) => m.personIds.includes(p.id))
            .map((p) => {
              const fast = plan.fasting.find((x) => x.memberId === p.id && x.day === m.day)?.type;
              return fast ? { ...p, fastingToday: fast } : p;
            });
          out.push({ lines: m.lines, eaters, servings: Object.values(m.portions).reduce((s, x) => s + x, 0) });
        }
        return out;
      },
      async propose(id, swap) {
        const { data, error } = await adminClient().rpc("propose_grocery_swap", { p_item: id, p_to: swap.ingredientId, p_grams: swap.grams, p_reason: swap.reason });
        return error || typeof data !== "string" ? { ok: false } : { ok: true, swapId: data };
      },
    };

    const r = await proposeForItem(deps, itemId);
    return reply(200, r);
  } catch {
    return reply(500, { status: "save_failed" });
  }
}
