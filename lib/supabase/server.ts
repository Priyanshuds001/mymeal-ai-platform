import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { publicEnv } from "./env";

/**
 * The database as the signed-in person: their session cookie is sent, so row-level security applies and `auth.uid()` is them.
 * Use this for everything a customer, cook or admin does. Server components cannot set cookies, so a refresh there is ignored
 * and the next server action or request does it.
 */
export async function userClient() {
  const { url, publishableKey } = publicEnv();
  const store = await cookies();
  return createServerClient(url, publishableKey, {
    db: { schema: "mymeal" },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (all) => {
        try {
          for (const c of all) store.set(c.name, c.value, c.options);
        } catch {
          // called from a server component: nothing to set
        }
      },
    },
  });
}
