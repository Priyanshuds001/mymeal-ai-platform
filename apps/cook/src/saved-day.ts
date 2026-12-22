import { createSessionStorage } from "@core/auth/secure-session-storage";
import { throughCopy, usable, type CopyStore, type DayCopy, type Read } from "@core/cook/offline";
import { secureStore, supabase } from "./supabase";

/** Spec 024: today's visits kept in the phone's secure store, for one cook and one day. */
const storage = createSessionStorage(secureStore);
const KEY = "cook-day";
const COOK = "cook-outbox-cook";

/** The date in India, where the visits happen. */
export const indiaToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

/** Who is signed in; remembered, because the session cannot be refreshed without a connection. */
export async function cookId() {
  const id = (await supabase.auth.getSession()).data.session?.user.id;
  if (id) await storage.setItem(COOK, id);
  return id ?? (await storage.getItem(COOK));
}

const store: CopyStore = {
  read: async () => {
    try {
      return JSON.parse((await storage.getItem(KEY)) ?? "null") as DayCopy | null;
    } catch {
      return null;
    }
  },
  write: async (copy) => (copy ? storage.setItem(KEY, JSON.stringify(copy)) : storage.removeItem(KEY)),
};

// one change at a time, so two reads cannot overwrite each other's copy
let last: Promise<unknown> = Promise.resolve();
const inTurn = <T,>(job: () => Promise<T>) => {
  const next = last.then(job, job);
  last = next.catch(() => {});
  return next;
};

export async function saved<T>(key: string, read: () => Promise<Read<T>>): Promise<Read<T>> {
  const result = await read();
  const id = await cookId();
  if (!id) return result;
  return inTurn(() => throughCopy(store, key, { cookId: id, day: indiaToday(), at: new Date().toISOString() }, async () => result)).catch(() => result);
}

/** Whether this cook has something saved for today. */
export async function hasDay() {
  const copy = await store.read();
  return !!copy && usable(copy, (await cookId()) ?? "", indiaToday()) !== null;
}

export const forgetDay = () => inTurn(async () => {
  await store.write(null);
  await storage.removeItem(COOK);
});

export const dropOldDay = () => inTurn(async () => {
  const copy = await store.read();
  if (copy && copy.day !== indiaToday()) await store.write(null);
});
