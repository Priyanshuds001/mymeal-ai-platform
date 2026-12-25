import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { emptyLog, type MealLog } from "@core/cook/log";
import { supabase } from "./supabase";

/**
 * The meal log being filled in, for one meal. Its id is made here so that sending it twice saves it once (AC-COOK-35).
 * While being filled in it is held in memory; once submitted without a connection it waits in the outbox (outbox.ts).
 */
export type Sent = { unchecked: string[]; stockNotSaved: string[]; onPhone?: boolean; signIn?: boolean };
type Job = { mealId: string; clientId: string; sent?: Sent };
type Value = [MealLog, (change: (log: MealLog) => MealLog) => void, { job?: Job; begin: (mealId: string) => void; done: (sent: Sent) => void }];

const Ctx = createContext<Value>([emptyLog(), () => {}, { begin: () => {}, done: () => {} }]);

const newId = () => "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

export function LogProvider({ children }: { children: ReactNode }) {
  const [state, set] = useState<{ log: MealLog; job?: Job }>({ log: emptyLog() });
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT") set({ log: emptyLog() }); });
    return () => data.subscription.unsubscribe();
  }, []);
  const setLog = useCallback((change: (log: MealLog) => MealLog) => set((s) => ({ ...s, log: change(s.log) })), []);
  const begin = useCallback((mealId: string) => set((s) => (s.job?.mealId === mealId ? s : { log: emptyLog(), job: { mealId, clientId: newId() } })), []);
  const done = useCallback((sent: Sent) => set((s) => (s.job ? { ...s, job: { ...s.job, sent } } : s)), []);
  return <Ctx.Provider value={[state.log, setLog, { job: state.job, begin, done }]}>{children}</Ctx.Provider>;
}

export const useLog = () => useContext(Ctx);
