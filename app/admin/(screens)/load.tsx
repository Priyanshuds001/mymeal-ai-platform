import type { ReactNode } from "react";
import { Shell } from "@/components/admin/shell";
import { allowedPages } from "@/lib/admin/screens/day";
import { indiaDate } from "@/lib/admin/screens/format";
import { loadAdminData, type ReadDb } from "@/lib/admin/screens/port";
import { requireArea } from "@/lib/auth/current-user";
import { can } from "@/lib/auth/permissions";
import { userClient } from "@/lib/supabase/server";

export type Query = Promise<Record<string, string | string[] | undefined>>;
export const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
export const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

/** Who is asking, and the database as them, so row-level security applies. */
export async function signedIn() {
  const me = await requireArea("admin");
  const db = await userClient();
  const read: ReadDb = {
    select: (table, columns, where) => db.from(table).select(columns).match(where ?? {}) as unknown as ReturnType<ReadDb["select"]>,
    rpc: (fn, args) => db.rpc(fn, args) as unknown as ReturnType<ReadDb["rpc"]>,
  };
  // cook verification, cook accounts and assignments share the same two admin roles (spec 003's table)
  return { me, db, read, allowed: can(me.session, "assign_cooks"), today: indiaDate(new Date().toISOString()) };
}

export async function Frame({ active, children }: { active: string; children: ReactNode }) {
  const me = await requireArea("admin");
  return <Shell active={active} pages={allowedPages(me.session)}>{children}</Shell>;
}

/** Reads what the screens show; a role that may not see it gets a message and nothing is read. */
export async function adminData(range?: { from: string; to: string }) {
  const s = await signedIn();
  const data = s.allowed ? await loadAdminData(s.read, range?.from ?? s.today, range?.to ?? s.today) : null;
  return { ...s, data };
}

export const NoAccess = ({ active }: { active: string }) => (
  <Frame active={active}>
    <main style={{ flex: "999 1 560px", padding: 32 }}>Your admin role cannot open this page. Ask a super admin.</main>
  </Frame>
);
