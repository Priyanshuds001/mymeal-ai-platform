import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { toSessionUser } from "@core/auth/session-user";
import type { SessionUser } from "@core/auth/types";
import { supabase } from "./supabase";
import { clearTrail } from "./nav";
import { clearLoaded } from "./useLoad";
import { clearAvatar } from "./avatar";
import { clearSuggestions } from "./meal-suggest";

/** `undefined` while the stored session is being read, `null` when nobody is signed in. */
type Value = { user: SessionUser | null | undefined; signOut: () => Promise<void> };
const Ctx = createContext<Value>({ user: undefined, signOut: async () => {} });

/** Who the database says is signed in: the token is checked with Supabase, then the person's role row is read (same rule as the web app). */
async function whoIsSignedIn(): Promise<SessionUser | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const { data: row } = await supabase.from("users").select("role, admin_role, active").eq("id", data.user.id).maybeSingle();
  return toSessionUser(row);
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined);

  const refresh = useCallback(async () => {
    try {
      setUser(await whoIsSignedIn());
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    void refresh();
    // Do not call Supabase from inside this callback; let it finish first.
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      // nothing one person saw may show for the next
      if (event === "SIGNED_OUT") { clearLoaded(); clearTrail(); clearAvatar(); clearSuggestions(); }
      setTimeout(() => void refresh(), 0);
    });
    const app = AppState.addEventListener("change", (s) => {
      if (s === "active") void supabase.auth.startAutoRefresh();
      else void supabase.auth.stopAutoRefresh();
    });
    return () => {
      sub.subscription.unsubscribe();
      app.remove();
    };
  }, [refresh]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, signOut }), [user, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useSession = () => useContext(Ctx);
