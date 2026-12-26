/** Visit logs written without a connection, kept on the phone until the database takes them. Storage and sending are passed in. */
/** `kind` is absent for a meal log. `at` is when the cook did it, for actions queued without a connection. */
export type Pending = { clientId: string; mealId: string; cookId: string; label: string; payload: unknown; failed?: string; kind?: "start" | "served"; at?: string };
export type Outcome = { ok: true } | { ok: false; refused: boolean; /** No connection or no sign-in: nothing else can be sent now either. */ stop?: boolean; message: string };
export type Store = { read(): Promise<Pending[]>; write(list: Pending[]): Promise<void> };

export const queue = (list: Pending[], item: Pending) => [...list.filter((p) => p.clientId !== item.clientId), item];

/**
 * Sends this cook's waiting logs, oldest first. No connection: stop and try later. Refused by the database: it can never succeed, so it
 * stays on the phone marked with the reason. Any other fault: only that meal waits, so one bad log cannot hold up the rest (MYAI-074). The list is read again before each change, so a log added meanwhile is not lost.
 */
export async function flush(store: Store, cookId: string, send: (item: Pending) => Promise<Outcome>) {
  const waiting = new Set<string>();
  for (const item of (await store.read()).filter((p) => p.cookId === cookId && !p.failed)) {
    if (waiting.has(item.mealId)) continue;
    const result = await send(item);
    if (!result.ok && result.stop) return;
    if (!result.ok && !result.refused) {
      waiting.add(item.mealId);
      continue;
    }
    const list = await store.read();
    await store.write(result.ok ? list.filter((p) => p.clientId !== item.clientId) : list.map((p) => (p.clientId === item.clientId ? { ...p, failed: result.message } : p)));
  }
}
