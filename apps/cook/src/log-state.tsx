import { createContext, useContext, useState, type ReactNode } from "react";
import { emptyLog, type MealLog } from "@core/cook/log";

/** The meal log being filled in. Held in memory only: saving and uploading (AC-COOK-34, 35) are not connected yet. */
const Ctx = createContext<[MealLog, (change: (log: MealLog) => MealLog) => void]>([emptyLog(), () => {}]);

export function LogProvider({ children }: { children: ReactNode }) {
  const [log, setLog] = useState(emptyLog);
  return <Ctx.Provider value={[log, setLog]}>{children}</Ctx.Provider>;
}

export const useLog = () => useContext(Ctx);

/** Example household from the design boards. */
export const MEMBERS = ["Asha", "Aarav", "Rohan"];
