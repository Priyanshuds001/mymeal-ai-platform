import { currentUser } from "@/lib/auth/current-user";
import { userClient } from "@/lib/supabase/server";

/**
 * AC-ADS-08: opens one cook document. The database checks the role and writes the audit row, then a link that lasts five minutes
 * is made as the signed-in admin, so storage's own policy applies too.
 */
export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const me = await currentUser();
  const refuse = (status: number) => new Response("That document cannot be opened.", { status, headers: { "Cache-Control": "no-store" } });
  if (!me) return refuse(401);
  const db = await userClient();
  const { data: path, error } = await db.rpc("admin_open_cook_file", { p_file: id });
  if (error || typeof path !== "string") return refuse(403);
  const { data, error: linkError } = await db.storage.from("cook-files").createSignedUrl(path, 300);
  if (linkError || !data) return refuse(404);
  return new Response(null, { status: 303, headers: { Location: data.signedUrl, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
