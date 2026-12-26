import { askPhoneRoute, outcomeFromReply, outcomeMessage, tokensFromReply } from "@core/auth/phone-reply";
import type { CookStatus } from "@core/admin/verification";
import type { Application } from "@core/cook/application";
import type { Idea } from "@core/cook/dish-service";
import type { DishCheck } from "@core/cook/log";
import { useCallback, useEffect, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { forgetDay, indiaToday, saved } from "./saved-day";
import { secureStore, supabase } from "./supabase";

const PHONE_KEY = "cook-phone";

export { indiaToday };

/** Everything the cook app reads and writes (spec 008). The database decides what this cook may see; the app only asks. */
export type VisitRow = {
  mealId: string; slot: string; status: string; visitStart: string; visitEnd: string; code: string; householdName: string; area: string | null;
  dish: string; members: string[]; avoid: string[]; fasting: Fast[]; logged: boolean;
};
export type Fast = { name: string; type: "upvas_food" | "fruits_milk"; rockSalt: boolean };
export type Today = { day: string; visits: VisitRow[]; newRequests: number };
export type Person = { id: string; name: string };
export type Visit = {
  mealId: string; day: string; slot: string; status: string; changed: boolean; visitStart: string; visitEnd: string;
  code: string; householdName: string; area: string | null; address: { line: string; notes: string | null } | null;
  recipe: { name: string; method: string | null; minutes: number | null; prep: string | null; oil: string; spice: string; packed: boolean } | null;
  ingredients: { id: string; name: string; grams: number }[]; eaters: (Person & { portion: number })[]; members: Person[];
  previous: { slot: string; dish: string } | null; avoid: string[]; note: string | null; fasting: Fast[]; logged: boolean;
};
export type Job = {
  id: string; status: string; code: string; area: string | null; name: string | null; people: number; meals: string[]; start: string; end: string | null;
  visitStart: string; visitEnd: string; diets: string[]; avoid: string[]; fasting: boolean; dishes?: string[];
};
export type Me = {
  name: string; area: string | null; experienceYears: number | null; languages: string[]; skills: string[]; cuisines: string[];
  status: string; homesToday: number; mealsThisWeek: number;
  availableDays: number[]; leaveRequests: number; rating: number | null; reviews: number;
};
export type ScheduleVisit = {
  mealId: string | null; jobId: string | null; slot: string; visitStart: string; code: string; area: string | null; accepted: boolean; people: number; upvas: boolean; home?: string | null; status?: string | null;
};
export type ScheduleDay = { day: string; leave: string | null; visits: ScheduleVisit[] };
export type Ratings = {
  count: number; average: number | null; taste: number | null; stars: number[]; recent: { code: string; stars: number; tags: string[] }[];
};
export type Earnings = {
  month: string; visits: number; homes: number; amountPaise: number | null; weeks: number[];
  days: { day: string; areas: string; visits: number; amountPaise: number | null }[]; nextPayoutOn: string | null;
};
export type Payouts = {
  next: { amountPaise: number; on: string } | null;
  history: { id: string; amountPaise: number; on: string; status: "processing" | "paid" }[];
};
export type Home = { id: string; code: string; area: string | null };
export type Report = { no: number; topic: string; detail: string; area: string | null; closed: boolean };
export type Notice = { id: string; message: string; created_at: string; read_at: string | null };

/** `refused` means the database said no, so trying again cannot help. `signIn` means the session has ended: only signing in again helps. `offline` means the server was not reached; `savedAt` marks a saved copy. */
export type Done<T = unknown> = { ok: true; data: T; savedAt?: string } | { ok: false; message: string; refused?: boolean; offline?: boolean; signIn?: boolean };

const SIGN_IN = "Your sign-in has ended. Log out and sign in again.";
const FAILED = "That did not work. Check your connection and try again.";

/** The database's own refusals are written for the person to read; anything else is not shown. */
const READABLE = ["42501", "23514", "22023", "23505"];
async function call<T>(name: string, args?: Record<string, unknown>): Promise<Done<T>> {
  try {
    const { data, error } = await supabase.rpc(name, args);
    if (!error) return { ok: true, data: data as T };
    const refused = READABLE.includes(error.code);
    // an answer from the server always carries a code; a request that never arrived has none
    return { ok: false, refused, offline: !error.code, message: refused ? `${error.message.charAt(0).toUpperCase()}${error.message.slice(1)}.` : FAILED };
  } catch {
    return { ok: false, offline: true, message: FAILED };
  }
}

export const readVisit = (meal: string) => saved<Visit>(`visit:${meal}`, () => call<Visit>("cook_visit", { p_meal: meal }));
export async function readToday() {
  const today = await saved<Today>("today", () => call<Today>("cook_today"));
  // fetched ahead, so each visit and its recipe open later without a connection
  if (today.ok && !today.savedAt) void (async () => { for (const v of today.data.visits) await readVisit(v.mealId); })().catch(() => {});
  return today;
}
export const readJobs = () => call<Job[]>("cook_jobs");
export const readMe = () => call<Me>("cook_me");
export const answerJob = (id: string, accept: boolean, reason?: string) => call("respond_assignment", { p_assignment: id, p_accept: accept, p_reason: reason ?? null });
/** `at` is given only when the press is being sent later (spec 024). */
export const startMeal = (meal: string, at?: string) => call("cook_start_meal", at ? { p_meal: meal, p_at: at } : { p_meal: meal });
export type DishAnswer = { suggestions?: Idea[]; results: DishCheck[] };
/** AC-CKR-11: the server checks dishes against health details the phone never holds. */
export async function askDishes(body: { mealId: string; turn?: number; check?: string[] }): Promise<Done<DishAnswer>> {
  const base = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "");
  if (!base || (!__DEV__ && !base.startsWith("https://"))) return { ok: false, message: FAILED };
  try {
    const send = (token = "") => fetch(`${base}/api/cook/dishes`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
    let res = await send((await supabase.auth.getSession()).data.session?.access_token);
    if (res.status === 401) {
      // MYAI-017: the server ended this session (for example when the account was set up); try once with a new one
      const { data } = await supabase.auth.refreshSession();
      if (data.session) res = await send(data.session.access_token);
      if (res.status === 401) return { ok: false, signIn: true, message: SIGN_IN };
    }
    const reply = (await res.json()) as DishAnswer & { status?: string };
    if (reply.status === "ok") return { ok: true, data: reply };
    return { ok: false, refused: res.status === 403, message: FAILED };
  } catch {
    return { ok: false, message: FAILED };
  }
}

/** Dishes are checked before the log is saved, also when it was waiting on the phone. A refused check leaves the database to decide. */
export async function saveLog(clientId: string, meal: string, log: unknown) {
  const made = (log as { made?: { name: string }[] }).made?.map((m) => m.name) ?? [];
  if (made.length) {
    const checked = await askDishes({ mealId: meal, check: made });
    if (!checked.ok && !checked.refused) return checked;
  }
  return call<{ unchecked: string[]; stockNotSaved: string[] }>("cook_save_log", { p_client_id: clientId, p_meal: meal, p_log: log });
}
export const serveMeal = (meal: string, note: string) => call("cook_serve_meal", { p_meal: meal, p_served: true, p_portions: true, p_kitchen: true, p_note: note || null });
export const saveStockCheck = (meal: string, levels: { item: string; level: string }[]) => call<number>("cook_stock_check", { p_meal: meal, p_levels: levels });

export type HomeStock = { id: string; name: string; bought: number | null; usedToday: number; left: number | null };
export const confirmIngredients = (meal: string, items: string[]) => call<number>("cook_confirm_ingredients", { p_meal: meal, p_items: items });
export const readHomeStock = (meal: string) => call<HomeStock[]>("cook_home_stock", { p_meal: meal });
export const saveProfile = (p: { area: string; years: number; languages: string[]; cuisines: string[]; skills: string[] }) =>
  call("update_my_cook_profile", { p_area: p.area, p_years: p.years, p_languages: p.languages, p_cuisines: p.cuisines, p_skills: p.skills });
export const readSchedule = (from: string, to: string) => call<ScheduleDay[]>("cook_schedule", { p_from: from, p_to: to });
export const readAvailability = () => call<string[]>("cook_availability");
export const saveAvailability = (slots: string[]) => call<number>("set_cook_availability", { p_slots: slots });
export const readLeave = () => call<import("@core/cook/schedule").LeaveRow[]>("cook_leave_list");
export const requestLeave = (days: string[], reason: string) => call<number>("request_cook_leave", { p_days: days, p_reason: reason });
export const readRatings = () => call<Ratings>("cook_ratings");
export const readReports = async (): Promise<Done<{ reports: Report[]; homes: Home[] }>> => {
  const [reports, homes] = await Promise.all([call<Report[]>("cook_report_list"), call<Home[]>("cook_homes")]);
  if (!reports.ok) return reports;
  return homes.ok ? { ok: true, data: { reports: reports.data, homes: homes.data } } : homes;
};
export const raiseReport = (topic: string, detail: string, home: string | null) => call<number>("raise_cook_report", { p_topic: topic, p_detail: detail, p_household: home });
export const readEarnings = () => call<Earnings>("cook_earnings");
export const readPayouts = () => call<Payouts>("cook_payouts");
export type CookFile = { kind: "meal_photo" | "photo_id" | "address_proof" | "hygiene" | "reference"; mealId: string | null };
export const readFiles = () => call<CookFile[]>("cook_file_list");
export const addFile = (kind: CookFile["kind"], path: string, meal: string | null) => call<string>("add_cook_file", { p_kind: kind, p_path: path, p_meal: meal });
export async function readNotices(): Promise<Done<Notice[]>> {
  const { data, error } = await supabase.from("notifications").select("id, message, created_at, read_at").order("created_at", { ascending: false }).limit(50);
  return error ? { ok: false, message: FAILED } : { ok: true, data: data as Notice[] };
}
export async function markRead(id: string): Promise<void> {
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
}
export interface ReadyHome {
  code: string;
  name: string | null;
  sentAt: string;
  items: { id?: string; name: string; grams: number; refill?: boolean; level?: string | null }[];
}
export async function readReadyItems(): Promise<Done<ReadyHome[]>> {
  const { data, error } = await supabase.rpc("cook_ready_items");
  return error ? { ok: false, message: FAILED } : { ok: true, data: (data ?? []) as ReadyHome[] };
}
export async function markAllRead(): Promise<Done> {
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  return error ? { ok: false, message: FAILED } : { ok: true, data: null };
}

const SIGN_IN_WORDS: Record<string, string> = {
  wrong: "That name and PIN do not match. After 5 tries, wait 15 minutes or ask the admin team.",
  bad_request: "Enter your name and all 4 digits.",
  too_many: "Too many tries. Wait a few minutes.",
  locked: "Too many wrong PINs. Wait 15 minutes.",
  admin_reset: "Your PIN is locked. Ask the admin team to reset it.",
  inactive: "Your account is switched off. Call the admin team.",
  not_ready: "This account cannot sign in yet. Ask the admin team.",
};

/** AC-COOK-08: the server checks the PIN and returns a one-time token; the phone swaps it for its own session. */
export async function signIn(name: string, pin: string): Promise<Done> {
  const base = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "");
  if (!base || (!__DEV__ && !base.startsWith("https://"))) return { ok: false, message: FAILED };
  try {
    const res = await fetch(`${base}/api/cook/sign-in`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, pin, device: await secureStore.getItemAsync(PHONE_KEY).catch(() => null) }) });
    const reply = (await res.json()) as { status?: string; tokenHash?: string; device?: string };
    // kept through sign-out: it lets this phone in even if someone else has locked the name (AC-SF2-07)
    if (reply.status === "ok" && reply.device) await secureStore.setItemAsync(PHONE_KEY, reply.device).catch(() => {});
    if (reply.status !== "ok" || !reply.tokenHash) return { ok: false, message: SIGN_IN_WORDS[reply.status ?? ""] ?? FAILED };
    const { error } = await supabase.auth.verifyOtp({ token_hash: reply.tokenHash, type: "magiclink" });
    return error ? { ok: false, message: FAILED } : { ok: true, data: null };
  } catch {
    return { ok: false, message: FAILED };
  }
}

export const signOut = async () => {
  await forgetDay().catch(() => {});
  return supabase.auth.signOut();
};

/** Reads again each time the screen comes to the front. Someone who is not signed in is sent to the sign-in screen. */
export function useCook<T>(read: () => Promise<Done<T>>, key = "") {
  const router = useRouter();
  const [state, set] = useState<{ data?: T; error?: string; loading: boolean; savedAt?: string }>({ loading: true });
  const [again, setAgain] = useState(0);
  // a saved copy is on screen: keep asking until the server answers
  useEffect(() => {
    if (!state.savedAt) return;
    const timer = setTimeout(() => setAgain((n) => n + 1), 30_000);
    return () => clearTimeout(timer);
  }, [state]);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      void (async () => {
        const { data, error } = await supabase.auth.getSession();
        // with no connection an old session cannot be renewed; that is not a sign-out
        if (!data.session && error?.name !== "AuthRetryableFetchError") return void (live && router.replace("/sign-in"));
        const r = await read();
        if (live) set(r.ok ? { data: r.data, savedAt: r.savedAt, loading: false } : { error: r.message, loading: false });
      })();
      return () => {
        live = false;
      };
      // `read` is remade on every render; `key` and `again` say when to read again.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, again, router]),
  );
  return { ...state, reload: () => setAgain((n) => n + 1) };
}

/** Spec 016 AC-CKR-13: signing in with a code by text message, then applying. The server counts the limits; signing in never gives the cook role. */
const phoneRoute = (body: Record<string, string>) => {
  const base = process.env.EXPO_PUBLIC_API_URL;
  return askPhoneRoute(__DEV__ || base?.startsWith("https://") ? base : undefined, { ...body, app: "cook" });
};
export async function sendCode(phone: string): Promise<Done> {
  const r = outcomeFromReply(await phoneRoute({ action: "send", phone }));
  return r.ok ? { ok: true, data: null } : { ok: false, message: outcomeMessage(r) };
}
export async function verifyCode(phone: string, code: string): Promise<Done> {
  try {
    const reply = await phoneRoute({ action: "verify", phone, code });
    const r = outcomeFromReply(reply);
    if (!r.ok) return { ok: false, message: outcomeMessage(r) };
    const tokens = tokensFromReply(reply);
    const { error } = tokens ? await supabase.auth.setSession(tokens) : { error: true };
    return error ? { ok: false, message: FAILED } : { ok: true, data: null };
  } catch {
    return { ok: false, message: FAILED };
  }
}
export const signedIn = async () => !!(await supabase.auth.getSession()).data.session;
export type MyApplication = { status: CookStatus; sentAt: string; reason: string | null; answers: Omit<Application, "documents"> } | null;
export const readApplication = () => call<MyApplication>("my_cook_application");
export const sendApplication = (a: Application) => call("submit_cook_application", { p: a });
