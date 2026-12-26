import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { toggle } from "@core/cook/application";
import type { Visit } from "./cook-data";
import { supabase } from "./supabase";

/** The visit that is open, and what has been ticked during it. The ticks stay on this phone (the hygiene checklist is not sent). */
type State = { visit?: Visit; ingredients: string[]; checks: string[]; serve: string[]; /** Ingredients the cook marked as "Out" for this visit. */ out: string[] };
type Lists = "ingredients" | "checks" | "serve";
const start: State = { ingredients: [], checks: [], serve: [], out: [] };
const Ctx = createContext<[State, (list: Lists, key: string) => void, (visit: Visit) => void, (levels: { item: string; level: string }[]) => void]>([start, () => {}, () => {}, () => {}]);

export function VisitProvider({ children }: { children: ReactNode }) {
  const [state, set] = useState(start);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT") set(start); });
    return () => data.subscription.unsubscribe();
  }, []);
  const tick = useCallback((list: Lists, key: string) => set((s) => ({ ...s, [list]: toggle(s[list], key) })), []);
  const open = useCallback((visit: Visit) => set((s) => (s.visit?.mealId === visit.mealId ? { ...s, visit } : { ...start, visit })), []);
  const mark = useCallback((levels: { item: string; level: string }[]) => set((s) => ({ ...s, out: [...s.out.filter((id) => !levels.some((l) => l.item === id)), ...levels.filter((l) => l.level === "Out").map((l) => l.item)] })), []);
  return <Ctx.Provider value={[state, tick, open, mark]}>{children}</Ctx.Provider>;
}

export const useVisit = () => useContext(Ctx);
