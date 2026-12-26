import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { createSessionStorage } from "@core/auth/secure-session-storage";
import { flush, queue, type Pending, type Store } from "@core/cook/outbox";
import { saveLog, serveMeal, startMeal, type Done } from "./cook-data";
import { cookId, dropOldDay } from "./saved-day";
import { secureStore, supabase } from "./supabase";

/** Spec 016 AC-CKR-09: logs waiting on this phone, in the phone's secure store because they are about a household. */
const storage = createSessionStorage(secureStore);
const KEY = "cook-outbox";
const listeners = new Set<(list: Pending[]) => void>();

const store: Store = {
  read: async () => {
    try {
      return JSON.parse((await storage.getItem(KEY)) ?? "[]") as Pending[];
    } catch {
      return [];
    }
  },
  write: async (list) => {
    await storage.setItem(KEY, JSON.stringify(list));
    listeners.forEach((tell) => tell(list));
  },
};

// one change at a time, so a new log and an upload cannot overwrite each other
let last: Promise<unknown> = Promise.resolve();
const inTurn = <T,>(job: () => Promise<T>) => {
  const next = last.then(job, job);
  last = next.catch(() => {});
  return next;
};

export async function keepLog(item: Omit<Pending, "cookId">) {
  const id = await cookId();
  if (!id) return false;
  await inTurn(async () => store.write(queue(await store.read(), { ...item, cookId: id })));
  return true;
}

export const sendWaiting = () =>
  inTurn(async () => {
    const id = (await supabase.auth.getSession()).data.session?.user.id;
    if (!id) return;
    await flush(store, id, async (p) => {
      const r = p.kind === "start" ? await startMeal(p.mealId, p.at)
        : p.kind === "served" ? await serveMeal(p.mealId, (p.payload as { note: string }).note)
        : await saveLog(p.clientId, p.mealId, p.payload);
      return r.ok ? { ok: true } : { ok: false, refused: r.refused ?? false, stop: r.offline || r.signIn, message: r.message };
    });
  });

/**
 * Does it now, or keeps it to send later. Anything already waiting for the same meal goes first, so a log never
 * reaches the server ahead of its "Start" (spec 024 AC-OFF-04).
 */
export async function sendOrKeep<T>(item: Omit<Pending, "cookId">, send: () => Promise<Done<T>>): Promise<Done<T> | { ok: true; kept: true; signIn?: boolean }> {
  await sendWaiting().catch(() => {});
  const id = await cookId();
  const behind = (await store.read()).some((p) => p.cookId === id && p.mealId === item.mealId && !p.failed);
  let result: Done<T> | null = null;
  if (!behind) {
    result = await send();
    if (result.ok || result.refused) return result;
  }
  if (await keepLog(item).catch(() => false)) return { ok: true, kept: true, signIn: !!result && !result.ok && result.signIn };
  return result && !result.ok ? result : { ok: false, message: "That did not work. Check your connection and try again." };
}

/** Sends what is waiting when the app opens, comes back to the front, and every half minute after that. */
export function useOutboxSync() {
  useEffect(() => {
    const send = () => {
      void sendWaiting().catch(() => {});
      void dropOldDay().catch(() => {});
    };
    send();
    const timer = setInterval(send, 30_000);
    const state = AppState.addEventListener("change", (s) => { if (s === "active") send(); });
    return () => { clearInterval(timer); state.remove(); };
  }, []);
}

/** This cook's waiting and unsendable logs. */
export function useWaiting() {
  const [list, setList] = useState<Pending[]>([]);
  useEffect(() => {
    let live = true;
    const show = (all: Pending[]) => void cookId().then((id) => { if (live) setList(all.filter((p) => p.cookId === id)); });
    listeners.add(show);
    void store.read().then(show);
    return () => { live = false; listeners.delete(show); };
  }, []);
  return list;
}
