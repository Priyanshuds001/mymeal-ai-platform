import { createContext, useContext, useState, type ReactNode } from "react";
import { toggle } from "@core/cook/application";

/** What has been ticked during this visit. Held in memory only: visit logging (spec 008 C) is not connected yet. */
type State = { ingredients: string[]; checks: string[]; serve: string[] };
const start: State = { ingredients: [], checks: [], serve: [] };
const Ctx = createContext<[State, (list: keyof State, key: string) => void]>([start, () => {}]);

export function VisitProvider({ children }: { children: ReactNode }) {
  const [state, set] = useState(start);
  return <Ctx.Provider value={[state, (list, key) => set((s) => ({ ...s, [list]: toggle(s[list], key) }))]}>{children}</Ctx.Provider>;
}

export const useVisit = () => useContext(Ctx);
