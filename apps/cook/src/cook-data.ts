import { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { supabase } from "./supabase";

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
  previous: { slot: string; dish: string } | null; avoid: string[]; fasting: Fast[]; logged: boolean;
};
export type Job = {
  id: string; status: string; code: string; area: string | null; name: string | null; people: number; meals: string[]; start: string; end: string | null;
  visitStart: string; visitEnd: string; diets: string[]; avoid: string[]; fasting: boolean;
};
export type Me = {
  name: string; area: string | null; experienceYears: number | null; languages: string[]; skills: string[]; cuisines: string[];
  status: string; homesToday: number; mealsThisWeek: number;
};
export type Notice = { id: string; message: string; created_at: string; read_at: string | null };

export type Done<T = unknown> = { ok: true; data: T } | { ok: false; message: string };

const FAILED = "That did not work. Check your connection and try again.";

/** The database's own refusals are written for the person to read; anything else is not shown. */
const READABLE = ["42501", "23514", "22023", "23505"];
async function call<T>(name: string, args?: Record<string, unknown>): Promise<Done<T>> {
  try {
    const { data, error } = await supabase.rpc(name, args);
    if (!error) return { ok: true, data: data as T };
    return { ok: false, message: READABLE.includes(error.code) ? `${error.message.charAt(0).toUpperCase()}${error.message.slice(1)}.` : FAILED };
  } catch {
    return { ok: false, message: FAILED };
  }
}

export const readToday = () => call<Today>("cook_today");
export const readVisit = (meal: string) => call<Visit>("cook_visit", { p_meal: meal });
export const readJobs = () => call<Job[]>("cook_jobs");
export const readMe = () => call<Me>("cook_me");
export const answerJob = (id: string, accept: boolean, reason?: string) => call("respond_assignment", { p_assignment: id, p_accept: accept, p_reason: reason ?? null });
export const startMeal = (meal: string) => call("cook_start_meal", { p_meal: meal });
export const saveLog = (clientId: string, meal: string, log: unknown) =>
  call<{ unchecked: string[]; stockNotSaved: string[] }>("cook_save_log", { p_client_id: clientId, p_meal: meal, p_log: log });
export const serveMeal = (meal: string, note: string) => call("cook_serve_meal", { p_meal: meal, p_served: true, p_portions: true, p_kitchen: true, p_note: note || null });
export const saveStockCheck = (meal: string, levels: { item: string; level: string }[]) => call<number>("cook_stock_check", { p_meal: meal, p_levels: levels });

export async function readNotices(): Promise<Done<Notice[]>> {
  const { data, error } = await supabase.from("notifications").select("id, message, created_at, read_at").order("created_at", { ascending: false }).limit(50);
  return error ? { ok: false, message: FAILED } : { ok: true, data: data as Notice[] };
}
export async function markAllRead(): Promise<Done> {
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  return error ? { ok: false, message: FAILED } : { ok: true, data: null };
}

const SIGN_IN_WORDS: Record<string, string> = {
  wrong: "That name and PIN do not match.",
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
    const res = await fetch(`${base}/api/cook/sign-in`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, pin }) });
    const reply = (await res.json()) as { status?: string; tokenHash?: string };
    if (reply.status !== "ok" || !reply.tokenHash) return { ok: false, message: SIGN_IN_WORDS[reply.status ?? ""] ?? FAILED };
    const { error } = await supabase.auth.verifyOtp({ token_hash: reply.tokenHash, type: "magiclink" });
    return error ? { ok: false, message: FAILED } : { ok: true, data: null };
  } catch {
    return { ok: false, message: FAILED };
  }
}

export const signOut = () => supabase.auth.signOut();

/** Reads again each time the screen comes to the front. Someone who is not signed in is sent to the sign-in screen. */
export function useCook<T>(read: () => Promise<Done<T>>, key = "") {
  const router = useRouter();
  const [state, set] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  const [again, setAgain] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      void (async () => {
        const { data } = await supabase.auth.getSession();
        if (!data.session) return void (live && router.replace("/sign-in"));
        const r = await read();
        if (live) set(r.ok ? { data: r.data, loading: false } : { error: r.message, loading: false });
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
