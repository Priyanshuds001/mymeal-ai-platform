import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "./env";

/**
 * The database as the person who sent this token (a phone app sends its sign-in token with each request). Row-level security applies
 * and `auth.uid()` is them. Nothing is stored: each request builds its own client from its own token.
 */
export function tokenClient(token: string) {
  const { url, publishableKey } = publicEnv();
  return createClient(url, publishableKey, {
    db: { schema: "mymeal" },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}
