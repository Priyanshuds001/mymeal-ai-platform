import { clientAddress } from "@/lib/auth/client-address";
import { handleFamily } from "@/lib/family/api";
import { createLimiter } from "@/lib/family/rate-limit";
import { adminClient } from "@/lib/supabase/admin";

/**
 * The family page's one server route (spec 011 AC-FAM-02 to 08). No sign-in: the link's token, sent in the body (not the address, so it
 * stays out of logs and referrers), is the only credential. All the rules (cut-down fields, the same answer for every kind of bad
 * link, limits, the database's own checks) are in `lib/family/api.ts`; this file only reads the request and hands the database to it.
 * The server key is used because the family has no database account; the database functions it calls check the link themselves and
 * return nothing about any other home.
 *
 * The limiter counts in this server process's memory (see rate-limit.ts for what that does and does not guarantee).
 */
const limiter = createLimiter();

const HEADERS = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const ip = clientAddress(request.headers);
  const r = await handleFamily(
    {
      limiter,
      async rpc(fn, args) {
        const { data, error } = await adminClient().rpc(fn, args);
        return { data, error: error ? { code: error.code } : null };
      },
    },
    { ip, body },
  );
  return Response.json(r.body, { status: r.status, headers: HEADERS });
}
