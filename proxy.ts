import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "@/lib/supabase/env";

/**
 * Keeps a staff session alive (spec 028, AC-ASI-10). The access token lasts an hour, and a page cannot save the renewed one, so without
 * this a second page read would present a used token and sign the person out. It only renews: who may see what is decided by
 * `requireStaff` and by the database.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, publishableKey } = publicEnv();
  const db = createServerClient(url, publishableKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (all) => {
        for (const c of all) request.cookies.set(c.name, c.value);
        response = NextResponse.next({ request });
        for (const c of all) response.cookies.set(c.name, c.value, c.options);
      },
    },
  });
  await db.auth.getUser();
  return response;
}

export const config = { matcher: "/admin/:path*" };
