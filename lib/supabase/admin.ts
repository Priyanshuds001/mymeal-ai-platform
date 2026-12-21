import { createClient } from "@supabase/supabase-js";
import { adminEnv } from "./env";

/**
 * The database as the server itself: the service-role key skips row-level security. Server code only, and only for what no
 * customer may write directly (swap offers, meal eaters, open safety flags). Every call must say whose data it touches and why.
 * Never import this from a client component, and never pass its result to one.
 */
export function adminClient() {
  const { url, serviceRoleKey } = adminEnv();
  return createClient(url, serviceRoleKey, {
    db: { schema: "mymeal" },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
