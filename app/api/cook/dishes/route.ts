import { bearerToken } from "@/lib/auth/bearer";
import { cookDishes, type CookVisitFacts, type DishPort } from "@/lib/cook/dish-service";
import { eatersFrom } from "@/lib/cook/dish-eaters";
import { adminClient } from "@/lib/supabase/admin";
import { tokenClient } from "@/lib/supabase/bearer-client";

/**
 * Spec 016 AC-CKR-11: dish ideas and the per-person safety check. The check needs health details, which a cook never sees, so it runs
 * here with the server key. Whose visit it is comes from the cook's own token (cook_visit refuses any other). The reply holds only dish
 * names, recipe text and plain reasons.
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

function livePort(cook: ReturnType<typeof tokenClient>, cookId: string): DishPort {
  const db = adminClient();
  const read = async <T>(query: PromiseLike<{ data: unknown; error: unknown }>) => {
    const { data, error } = await query;
    if (error) throw new Error("read failed");
    return (data ?? []) as T;
  };
  return {
    async visit(mealId) {
      const { data, error } = await cook.rpc("cook_visit", { p_meal: mealId });
      if (error) {
        if (error.code === "42501") return null;
        throw new Error("visit failed");
      }
      const v = data as { householdId: string; day: string; slot: CookVisitFacts["slot"]; recipe: { name: string } | null };
      return { householdId: v.householdId, day: v.day, slot: v.slot, planned: v.recipe?.name ?? null };
    },
    async eaters(householdId, day, slot) {
      const profiles = await read<Parameters<typeof eatersFrom>[1]>(
        db.from("health_profiles").select("id, name, diet, conditions, unmapped_conditions, medicines, dislikes, pregnant, breastfeeding, birth_date, age_years").eq("household_id", householdId),
      );
      const ids = profiles.map((p) => p.id);
      const [allergies, fasts, consent, preferences] = await Promise.all([
        read<Parameters<typeof eatersFrom>[2]>(db.from("allergies").select("profile_id, allergen, confirmed").in("profile_id", ids)),
        read<Parameters<typeof eatersFrom>[3]>(db.from("fasting_days").select("profile_id, kind, on_date, weekday, fasting_type, status, ends_at_night").in("profile_id", ids)),
        read<Parameters<typeof eatersFrom>[4]>(db.from("consent_records").select("profile_id, action, seq").in("profile_id", ids)),
        read<NonNullable<Parameters<typeof eatersFrom>[6]>>(db.from("food_preferences").select("profile_id, dislikes").in("profile_id", ids)),
      ]);
      return eatersFrom(day, profiles, allergies, fasts, consent, slot, preferences);
    },
    async store(mealId, dishes, rows) {
      if (!dishes.length) return;
      await read(db.from("dish_checks").delete().eq("meal_id", mealId).eq("cook_id", cookId).in("dish", dishes));
      if (!rows.length) return;
      const at = new Date().toISOString();
      await read(db.from("dish_checks").insert(rows.map((r) => ({ meal_id: mealId, cook_id: cookId, dish: r.dish, profile_id: r.profileId, ok: r.ok, reason: r.reason, checked_at: at }))));
    },
  };
}

export async function POST(request: Request) {
  try {
    const token = bearerToken(request.headers.get("authorization"));
    if (!token) return reply(401, { status: "sign_in" });
    const cook = tokenClient(token);
    const { data, error } = await cook.auth.getUser(token);
    if (error || !data.user) return reply(401, { status: "sign_in" });
    const result = await cookDishes(livePort(cook, data.user.id), await request.json().catch(() => null));
    return reply(result.status === "bad_request" ? 400 : result.status === "not_yours" ? 403 : 200, result);
  } catch {
    return reply(500, { status: "save_failed" });
  }
}
