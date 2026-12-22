import { createContext, useContext, useState, type ReactNode } from "react";
import { emptyApplication, type Application } from "@core/cook/application";

/** The application being filled in. Held in memory until it is sent. */
const Ctx = createContext<[Application, (patch: Partial<Application>) => void]>([emptyApplication(), () => {}]);

export function DraftProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState(emptyApplication);
  return <Ctx.Provider value={[draft, (patch) => setDraft((d) => ({ ...d, ...patch }))]}>{children}</Ctx.Provider>;
}

export const useDraft = () => useContext(Ctx);
