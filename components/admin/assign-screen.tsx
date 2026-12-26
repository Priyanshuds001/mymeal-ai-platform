import Link from "next/link";
import type { AssignFilters, assignView } from "@/lib/admin/screens/views";
import type { MealSlot } from "@/lib/admin/types";
import { ActionForm, type Action } from "./action-form";
import { Avatar, button, C, card, chip, darkCard, input, note, Page, Tag } from "./ui";

export function AssignPage({ view, homes, filters, replace, emptyMeals, assign }: {
  view: NonNullable<ReturnType<typeof assignView>>;
  homes: { id: string; label: string }[];
  filters: AssignFilters;
  /** Set when changing the cook of an existing assignment. */
  replace: { assignmentId: string; cook: string; from: string } | null;
  emptyMeals: MealSlot[];
  assign: Action;
}) {
  const { home } = view;
  const href = (over: AssignFilters) => {
    const next = { ...filters, ...over };
    const q = new URLSearchParams({ home: home.id });
    if (replace) q.set("replace", replace.assignmentId);
    for (const key of ["area", "skill", "free", "fewest"] as const) if (next[key]) q.set(key, "1");
    return `/admin/assign?${q}`;
  };
  const filter = (key: keyof AssignFilters, label: string) => <Link key={key} href={href({ [key]: !filters[key] })} style={chip(!!filters[key])} aria-current={filters[key] ? "true" : undefined}>{label}</Link>;
  const meals = emptyMeals.length ? emptyMeals : home.mealList;
  const nothingToAssign = !replace && emptyMeals.length === 0;
  const row = (label: string, value: string | number) => <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}><span style={{ color: C.onDark }}>{label}</span><b style={{ textAlign: "right" }}>{value}</b></div>;

  return (
    <Page title="Assign a cook" sub="You decide who cooks for this household." gap={24} actions={<Link href="/admin/overview" style={button.plain}>Overview</Link>}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
        <div style={{ ...darkCard, flex: "1 1 300px" }}>
          <div>
            <div style={{ fontSize: 12, color: C.onDark }}>Household</div>
            <div style={{ fontSize: 22, fontWeight: 800 }}>{home.title}</div>
          </div>
          {homes.length > 1 ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {homes.map((h) => <Link key={h.id} href={`/admin/assign?home=${h.id}`} style={{ ...chip(false), height: 28, ...(h.id === home.id ? { background: C.lime, color: C.dark, border: "none" } : { background: "#1C1F36", color: "#E6E8F2", border: "none" }) }}>{h.label}</Link>)}
            </div>
          ) : null}
          <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 14 }}>
            {row("Plan", home.plan)}
            {row("People", home.people)}
            {row("Meals", home.meals)}
            {row("Starts", home.starts)}
            {row("Visits", home.visits)}
          </div>
          {home.noAddress ? <div role="status" style={{ fontSize: 13, fontWeight: 700, color: "#FFD27A" }}>This home has not saved an address. A cook cannot find it until the family adds one in their app, under Profile.</div> : null}
          <div>
            <div style={{ fontSize: 12, color: C.onDark, marginBottom: 8 }}>The cook must be able to handle</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {view.needs.length ? view.needs.map((n) => <Tag key={n} tone="dark">{n}</Tag>) : <Tag tone="dark">Nothing special</Tag>}
            </div>
          </div>
          <div style={{ fontSize: 12, color: C.onDark }}>The cook sees recipes and prep notes only, not the health profile.</div>
        </div>
        <div style={{ ...card, flex: "2 1 420px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Available cooks</h2>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {home.area ? filter("area", `${home.area} area`) : null}
              {filter("skill", "Allergy-aware")}
              {filter("free", home.freeLabel)}
              {filter("fewest", "Fewest homes today")}
            </div>
          </div>
          {replace ? <div style={{ fontSize: 13, marginTop: 12 }}>Replacing <b>{replace.cook}</b>. The plan and history stay with the home.</div> : null}
          {nothingToAssign ? <div style={{ fontSize: 13, marginTop: 12 }}>Every meal of this home has a cook. Use Change on All assignments to swap one.</div> : null}
          {view.cooks.map((c) => (
            <ActionForm key={c.id} action={assign} style={{ borderBottom: `1px solid ${C.rule}`, padding: "14px 0" }}
              fields={{ householdId: home.id, cookId: c.id, ...(replace ? { replace: replace.assignmentId } : { from: home.from, ...(home.until ? { until: home.until } : {}) }) }}>
              {replace ? null : meals.map((m) => <input key={m} type="hidden" name="meals" value={m} />)}
              <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                <Avatar name={c.name} size={44} />
                <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>{c.name}</div>
                  <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{c.sub}</div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                    <Tag tone={c.free ? "green" : "amber"}>{c.badge}</Tag>
                    {c.skills.map((s) => <Tag key={s}>{s}</Tag>)}
                  </div>
                </div>
                {replace ? <input type="date" name="from" aria-label="From" defaultValue={replace.from} min={replace.from} required style={{ ...input, width: 170, height: 40 }} /> : null}
                {nothingToAssign || c.name === replace?.cook ? null : <button type="submit" style={{ ...button.primary, fontSize: 14, padding: "0 22px" }}>Assign</button>}
              </div>
            </ActionForm>
          ))}
          {view.cooks.length === 0 ? <div style={{ fontSize: 13, color: C.muted, padding: "14px 0" }}>No approved cook matches.</div> : null}
          <div style={note}>The cook gets a request to accept. The household is told who is coming once they accept.</div>
        </div>
      </div>
    </Page>
  );
}
