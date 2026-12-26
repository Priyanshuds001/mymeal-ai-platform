import { describe, expect, it } from "vitest";
import { flush, queue, type Outcome, type Pending } from "./outbox";

const item = (clientId: string, cookId = "c1"): Pending => ({ clientId, mealId: `meal-${clientId}`, cookId, label: "Lunch", payload: { note: "x" } });
function memory(start: Pending[]) {
  let list = start;
  return { read: async () => list, write: async (next: Pending[]) => void (list = next), now: () => list };
}
const offline: Outcome = { ok: false, refused: false, stop: true, message: "no network" };

describe("AC-CKR-09 a log submitted offline", () => {
  it("is kept once, however often it is submitted", () => {
    expect(queue(queue([], item("a")), item("a"))).toHaveLength(1);
    expect(queue([item("a")], item("b")).map((p) => p.clientId)).toEqual(["a", "b"]);
  });
  it("stays on the phone while there is no connection", async () => {
    const store = memory([item("a"), item("b")]);
    const tried: string[] = [];
    await flush(store, "c1", async (p) => { tried.push(p.clientId); return offline; });
    expect(tried).toEqual(["a"]);
    expect(store.now()).toHaveLength(2);
  });
  it("uploads once when the connection returns", async () => {
    const store = memory([item("a")]);
    let sends = 0;
    const send = async (): Promise<Outcome> => { sends++; return { ok: true }; };
    await flush(store, "c1", send);
    await flush(store, "c1", send);
    expect(sends).toBe(1);
    expect(store.now()).toEqual([]);
  });
  it("that can never be sent is kept, marked, and not tried again", async () => {
    const store = memory([item("a"), item("b")]);
    const tried: string[] = [];
    const send = async (p: Pending): Promise<Outcome> => { tried.push(p.clientId); return p.clientId === "a" ? { ok: false, refused: true, message: "Already logged." } : { ok: true }; };
    await flush(store, "c1", send);
    await flush(store, "c1", send);
    expect(tried).toEqual(["a", "b"]);
    expect(store.now()).toEqual([{ ...item("a"), failed: "Already logged." }]);
  });
  it("MYAI-074 that the server cannot take now does not hold up other meals, only later steps of the same meal", async () => {
    const start = { ...item("s1"), mealId: "m1", kind: "start" as const };
    const store = memory([start, { ...item("a"), mealId: "m1" }, item("b")]);
    const tried: string[] = [];
    await flush(store, "c1", async (p) => { tried.push(p.clientId); return p.clientId === "s1" ? { ok: false, refused: false, message: "Server fault." } : { ok: true }; });
    expect(tried).toEqual(["s1", "b"]);
    expect(store.now().map((p) => p.clientId)).toEqual(["s1", "a"]);
    expect(store.now()[0].failed).toBeUndefined();   // tried again next time
  });
  it("is only sent by the cook who wrote it", async () => {
    const store = memory([item("a", "c2")]);
    await flush(store, "c1", async () => ({ ok: true }));
    expect(store.now()).toHaveLength(1);
  });
});
