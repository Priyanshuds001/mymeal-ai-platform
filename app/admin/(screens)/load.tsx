import type { ReactNode } from "react";
import { Shell } from "@/components/admin/shell";
import type { Action } from "@/components/admin/action-form";
import { CookExtras } from "@/components/admin/work-screens";
import type { AdminData } from "@/lib/admin/screens/data";
import { allowedPages } from "@/lib/admin/screens/day";
import { dayMonth, indiaDate } from "@/lib/admin/screens/format";
import { loadAdminData, type ReadDb } from "@/lib/admin/screens/port";
import { requireArea } from "@/lib/auth/current-user";
import { can } from "@/lib/auth/permissions";
import { userClient } from "@/lib/supabase/server";
import { signOutStaff } from "../sign-in/actions";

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
  return <Shell active={active} pages={allowedPages(me.session)} signOut={signOutStaff}>{children}</Shell>;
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

const KINDS: Record<string, string> = { photo_id: "Photo ID", address_proof: "Address proof", hygiene: "Hygiene certificate", reference: "Reference" };

/** A cook's documents, and for an approved applicant the account step, which only a super admin takes (AC-ADS-08, 09). */
export async function cookExtras(s: Pick<Awaited<ReturnType<typeof signedIn>>, "db" | "me">, data: AdminData, cookId: string, create: Action) {
  const { data: files, error } = await s.db.from("cook_files").select("id,kind,created_at").eq("cook_id", cookId).neq("kind", "meal_photo").order("created_at", { ascending: false });
  if (error) throw new Error("Could not read documents");
  const cook = data.cooks.find((c) => c.id === cookId);
  const ready = cook?.applicant && cook.status === "approved" && s.me.session.adminRole === "super_admin";
  return (
    <CookExtras
      documents={(files ?? []).map((f) => ({ id: f.id as string, label: KINDS[f.kind as string] ?? "Document", added: dayMonth(indiaDate(f.created_at as string)) }))}
      account={ready ? { cookId, name: cook.name, action: create } : null}
    />
  );
}
