import type { Limiter } from "./rate-limit";

/**
 * The family page's server side (spec 011 AC-FAM-02, 03, 04, 06, 07). The family has no sign-in: the link's token is the only credential, so
 * everything here is about being careful with it. A wrong, malformed, switched-off or expired link all give the same plain answer, the
 * body is cut down to the fields the page may show, and the database functions (which hash the token and check the home, the switches
 * and the expiry) stay the final authority. The database call is passed in so this can be tested without one.
 */
export interface FamilyDeps {
  rpc(fn: string, args: Record<string, unknown>): Promise<{ data: unknown; error: { code?: string } | null }>;
  limiter: Limiter;
}

export interface FamilyReply {
  status: number;
  body: Record<string, unknown>;
}

const NOT_WORKING: FamilyReply = { status: 404, body: { status: "link_not_working" } };
const BAD: FamilyReply = { status: 400, body: { status: "bad_request" } };
const TRY_AGAIN: FamilyReply = { status: 503, body: { status: "try_again" } };

const TOKEN = /^[A-Za-z0-9_-]{32,200}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CATEGORIES = ["late", "quality", "missing", "other"];

/** Per address and per link, per minute; and reports per link per hour. The database's caps are the hard limits (see rate-limit.ts). */
const PER_ADDRESS = 60;
const PER_LINK = 30;
const REPORTS_PER_HOUR = 5;
const MINUTE = 60_000;
const HOUR = 3_600_000;

const asText = (v: unknown, max: number): string | null => (typeof v === "string" && v.length <= max ? v : null);

function meals(data: unknown): Record<string, unknown>[] {
  const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
  // an allow-list, not a delete-list: a field the database function adds later never reaches the family page by accident
  return rows.map((r) => ({
    mealId: r.meal_id,
    date: r.slot_date,
    slot: r.slot,
    dish: r.dish ?? null,
    status: r.status_word,
    cook: r.cook_first || null,
    options: Array.isArray(r.options) ? (r.options as unknown[]).filter((o): o is string => typeof o === "string") : null,
    chosen: typeof r.chosen === "string" ? r.chosen : null,
  }));
}

export async function handleFamily(deps: FamilyDeps, req: { ip: string; body: unknown }): Promise<FamilyReply> {
  const b = typeof req.body === "object" && req.body !== null ? (req.body as Record<string, unknown>) : null;
  const action = b?.action;
  if (!b || (action !== "info" && action !== "meals" && action !== "choose" && action !== "report")) return BAD;

  if (!deps.limiter.allow(`ip:${req.ip}`, PER_ADDRESS, MINUTE)) return { status: 429, body: { status: "slow_down" } };
  const token = b.token;
  if (typeof token !== "string" || !TOKEN.test(token)) return NOT_WORKING; // same answer as a wrong link; no database call
  if (!deps.limiter.allow(`link:${token}`, PER_LINK, MINUTE)) return { status: 429, body: { status: "slow_down" } };

  try {
    if (action === "info") {
      const { data, error } = await deps.rpc("family_info", { p_token: token });
      if (error) return error.code === "P0002" ? NOT_WORKING : TRY_AGAIN;
      const r = Array.isArray(data) ? (data as Record<string, unknown>[])[0] : undefined;
      if (!r) return NOT_WORKING;
      // only the family's name and the five switches; the page hides what is switched off
      return {
        status: 200,
        body: { status: "ok", info: { name: typeof r.family_name === "string" ? r.family_name : "", canView: r.can_view === true, canChoose: r.can_choose === true, canRate: r.can_rate === true, canReport: r.can_report === true, canMessage: r.can_message === true } },
      };
    }

    if (action === "meals") {
      const { data, error } = await deps.rpc("family_meals", { p_token: token });
      if (error) return error.code === "P0002" ? NOT_WORKING : TRY_AGAIN;
      return { status: 200, body: { status: "ok", meals: meals(data) } };
    }

    if (action === "choose") {
      const mealId = b.mealId;
      const option = asText(b.option, 120);
      if (typeof mealId !== "string" || !UUID.test(mealId) || !option || option.trim() === "") return BAD;
      const { error } = await deps.rpc("family_choose", { p_token: token, p_meal: mealId, p_option: option });
      if (!error) return { status: 200, body: { status: "ok" } };
      if (error.code === "P0002") return NOT_WORKING;
      if (error.code === "23514") return { status: 409, body: { status: "cook_started" } };
      if (error.code === "55000") return { status: 409, body: { status: "choice_closed" } };
      if (error.code === "22023") return { status: 400, body: { status: "not_offered" } };
      return TRY_AGAIN;
    }

    const category = b.category;
    const detail = asText(b.detail, 1000)?.trim() ?? "";
    const meal = b.meal === undefined || b.meal === null ? null : asText(b.meal, 80);
    if (typeof category !== "string" || !CATEGORIES.includes(category) || detail.length < 10 || (b.meal != null && meal === null)) return BAD;
    if (!deps.limiter.allow(`report:${token}`, REPORTS_PER_HOUR, HOUR)) return { status: 429, body: { status: "slow_down" } };
    const { error } = await deps.rpc("family_report", { p_token: token, p_category: category, p_meal: meal, p_detail: detail });
    if (!error) return { status: 200, body: { status: "ok" } };
    if (error.code === "P0002") return NOT_WORKING;
    if (error.code === "23514") return { status: 200, body: { status: "too_many_open" } };
    if (error.code === "22023") return BAD;
    return TRY_AGAIN;
  } catch {
    return TRY_AGAIN;
  }
}
