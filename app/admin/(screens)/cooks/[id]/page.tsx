import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProfileScreen } from "@/components/admin/cooks-screens";
import { dayMonth, indiaDate } from "@/lib/admin/screens/format";
import { profileView } from "@/lib/admin/screens/views";
import { createFromApplication } from "../../day-actions";
import { removeCook, resetPin, saveCook, setActive, stopAssignment } from "../../actions";
import { adminData, cookExtras, Frame, NoAccess, one, type Query } from "../../load";

export const metadata: Metadata = { title: "Cook · Admin" };
const ACTIVE = "/admin/cooks";
type Params = Promise<{ id: string }>;

export default function Page({ params, searchParams }: { params: Params; searchParams: Query }) {
  return (
    <Suspense fallback={<p style={{ padding: 32 }}>Loading…</p>}>
      <Screen params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Screen({ params, searchParams }: { params: Params; searchParams: Query }) {
  await connection();
  const [{ id }, q] = [await params, await searchParams];
  const { data, db, me, today } = await adminData();
  if (!data) return <NoAccess active={ACTIVE} />;
  const view = profileView(data, id, today);
  if (!view) notFound();

  const { data: info } = await db.rpc("cook_pin_info", { p_user: id });
  const updated = (info as { updatedAt?: string } | null)?.updatedAt;
  const panel = one(q.panel);
  const extras = await cookExtras({ db, me }, data, id, createFromApplication);
  return (
    <Frame active={ACTIVE}>
      <ProfileScreen
        extras={extras}
        view={view}
        pinChanged={updated ? dayMonth(indiaDate(updated)) : null}
        panel={panel === "pin" || panel === "delete" ? panel : null}
        others={data.cooks.filter((c) => c.id !== id && c.status === "approved" && c.active && !c.suspended && !c.removed).map((c) => ({ id: c.id, name: c.name }))}
        actions={{ resetPin, setActive, remove: removeCook, stop: stopAssignment, save: saveCook }}
      />
    </Frame>
  );
}
