import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AddHomeScreen, DeleteHomeScreen, EditHomeScreen, FamilyLinkScreen, HomeScreen, MemberScreen, type HomeView, type LinkView } from "@/components/admin/customer-screens";
import { DishChoices } from "@/components/admin/dish-choices";
import { capital, dayMonth, indiaDate } from "@/lib/admin/screens/format";
import {
  addMember, changeHomeService, createHome, deleteHome, makeFamilyLink, removeMember, revealMember, saveHome, saveMember, setFamilyLink,
} from "../../customer-actions";
import { findDishes, sendDishes, type ChoiceMeal } from "../../dish-actions";
import { Frame, NoAccess, one, signedIn, type Query } from "../../load";

export const metadata: Metadata = { title: "Home · Admin" };
const ACTIVE = "/admin/customers";
type Params = Promise<{ id: string }>;

export default function Page({ params, searchParams }: { params: Params; searchParams: Query }) {
  return (
    <Suspense fallback={<p style={{ padding: 32 }}>Loading…</p>}>
      <Screen params={params} searchParams={searchParams} />
    </Suspense>
  );
}

interface HomeData {
  householdId: string; code: string; name: string; flat: string | null; area: string | null; whatsapp: string | null; status: string | null; deleted?: boolean; plan: string | null; since: string;
  foodRules: string[]; favourites: string[]; avoid: string[]; notes: string | null; menuApproval: boolean;
  members: { id: string; name: string; relation: string | null; holder: boolean; consent: boolean }[];
  cooks: { cook: string | null; meals: string[]; from: string; until: string | null }[];
  served: number; openIssues: number;
  link: { active: boolean; expiresAt: string; view: boolean; choose: boolean; rate: boolean; report: boolean; message: boolean } | null;
}

/** One home. Which part shows is in the address as plain ids; health details are never there. */
async function Screen({ params, searchParams }: { params: Params; searchParams: Query }) {
  await connection();
  const [{ id }, q] = [await params, await searchParams];
  const s = await signedIn();
  const role = s.me.session.adminRole ?? "";
  if (!["super_admin", "operations", "support"].includes(role)) return <NoAccess active={ACTIVE} />;
  const canEdit = role !== "support";

  if (id === "new") {
    return <Frame active={ACTIVE}>{canEdit ? <AddHomeScreen create={createHome} /> : <p style={{ padding: 32 }}>Only operations or a super admin can add a home.</p>}</Frame>;
  }

  const { data, error } = await s.db.rpc("admin_home", { p_household: id });
  if (error) {
    if (error.code === "P0002" || error.code === "22P02") notFound();
    throw new Error("Could not read the home");
  }
  const d = data as HomeData;
  const today = s.today;
  const view = one(q.view);
  const member = d.members.find((m) => m.id === one(q.member));
  const link: LinkView | null = d.link ? {
    active: d.link.active, expired: indiaDate(d.link.expiresAt) < today, until: dayMonth(indiaDate(d.link.expiresAt)),
    view: d.link.view, choose: d.link.choose, rate: d.link.rate, report: d.link.report,
  } : null;
  // AC-CHO-01: only where the family may choose on a working link
  const choosing = view === "family" && !!link?.choose && link.active && !link.expired;
  const choices = choosing ? await s.db.rpc("admin_choice_meals", { p_household: id }) : null;
  const given = d.members.filter((m) => m.consent).length;
  const home: HomeView = {
    id: d.householdId, code: d.code, name: d.name, flat: d.flat ?? "", area: d.area ?? "", whatsapp: d.whatsapp ?? "",
    plan: d.plan === "trial" ? "Free trial" : d.plan ? capital(d.plan) : "No plan", status: d.deleted ? "Deleted" : d.status ? capital(d.status.replace("_", " ")) : "No subscription",
    consent: `Given by ${given} of ${d.members.length}`, link: !link ? "Not made" : link.expired ? "Expired" : link.active ? `Active to ${link.until}` : "Off",
    served: d.served, openIssues: d.openIssues, rules: d.foodRules, favourites: d.favourites, avoid: d.avoid, notes: d.notes ?? "", menuApproval: d.menuApproval,
    members: d.members.map((m) => ({ ...m, relation: m.relation ?? "" })),
    cooks: d.cooks.map((c) => ({ meals: c.meals.map(capital).join(", "), cook: c.cook ?? "None yet", from: c.from > today || c.cook ? dayMonth(c.from) : "-" })),
    deleted: d.deleted === true, canPause: d.status === "active", canCancel: ["active", "paused", "pending_payment"].includes(d.status ?? ""),
  };

  return (
    <Frame active={ACTIVE}>
      {member && canEdit ? (
        <MemberScreen key={member.id} householdId={home.id} member={member} act={{ reveal: revealMember, save: saveMember, remove: removeMember }} />
      ) : view === "edit" && canEdit ? (
        <EditHomeScreen home={home} save={saveHome} />
      ) : view === "family" ? (
        <FamilyLinkScreen key={home.id} home={home} link={link} act={{ make: makeFamilyLink, set: setFamilyLink }}>
          {choices && !choices.error ? <DishChoices householdId={home.id} meals={(choices.data ?? []) as ChoiceMeal[]} act={{ find: findDishes, send: sendDishes }} /> : null}
        </FamilyLinkScreen>
      ) : view === "remove" ? (
        <DeleteHomeScreen home={home} remove={deleteHome} />
      ) : (
        <HomeScreen home={home} canEdit={canEdit} act={{ addMember, service: changeHomeService }} />
      )}
    </Frame>
  );
}
