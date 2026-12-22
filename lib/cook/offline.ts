/** Spec 024: the cook's day saved on the phone, and what waiting actions look like on screen. Storage is passed in. */
import type { Pending } from "./outbox";

export type DayCopy = { cookId: string; day: string; at: string; values: Record<string, unknown> };
export type CopyStore = { read(): Promise<DayCopy | null>; write(copy: DayCopy | null): Promise<void> };
export type Read<T> = { ok: true; data: T; savedAt?: string } | { ok: false; message: string; refused?: boolean; offline?: boolean };

export const usable = (copy: DayCopy | null, cookId: string, day: string) => (copy && copy.cookId === cookId && copy.day === day ? copy : null);

/** Reads from the server and keeps a copy. With no connection the copy answers, with the time it was read. */
export async function throughCopy<T>(store: CopyStore, key: string, who: { cookId: string; day: string; at: string }, read: () => Promise<Read<T>>): Promise<Read<T>> {
  const result = await read();
  const stored = await store.read();
  const copy = usable(stored, who.cookId, who.day);
  if (stored && !copy) await store.write(null);
  if (result.ok) {
    await store.write({ cookId: who.cookId, day: who.day, at: who.at, values: { ...copy?.values, [key]: result.data } });
    return result;
  }
  if (!copy || !(key in copy.values)) return result;
  if (result.offline) return { ok: true, data: copy.values[key] as T, savedAt: copy.at };
  if (result.refused) {
    const values = { ...copy.values };
    delete values[key];
    await store.write({ ...copy, values });
  }
  return result;
}

/** AC-OFF-03: when the copy on screen was read, in India time. */
export function savedLine(at: string) {
  const d = new Date(new Date(at).getTime() + 5.5 * 3600_000);
  const h = d.getUTCHours();
  return `Saved copy from ${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, "0")} ${h < 12 ? "am" : "pm"}.`;
}

type Meal = { mealId: string; status: string; logged?: boolean };

export function withWaiting<T extends Meal>(meal: T, waiting: Pending[]): T {
  return waiting.filter((p) => p.mealId === meal.mealId && !p.failed).reduce<T>((m, p) => {
    if (p.kind === "start") return { ...m, status: "preparing" };
    if (p.kind === "served") return { ...m, status: "served" };
    return { ...m, logged: true };
  }, meal);
}
