import Link from "next/link";
import { Fragment, type CSSProperties, type ReactNode } from "react";
import type { Recommendation } from "@/lib/admin/recommend";
import { ActionForm, type Action } from "./action-form";
import { button, C, card, CardHead, ChipLink, input, Later, Line, note, off, Page, small, Tag, type Tone } from "./ui";

export interface Stat { label: string; value: ReactNode; sub: string; tone?: string; details?: { label: string; value: string }[] }
export interface Need { count: number; title: string; sub: string; href: string; action: string; urgent?: boolean }
export interface VisitLine { id: string; time: string; home: string; cook: string; cooking: string; status: string; tone: Tone }

const row: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-start" };
const muted: CSSProperties = { color: C.muted };

function Stats({ items }: { items: Stat[] }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
      {items.map((s, i) => {
        const tile = { ...card, flex: "1 1 136px", borderRadius: 18, padding: 16 };
        const inside = (
          <>
            <div style={{ fontSize: 12, color: C.muted, fontWeight: 600 }}>{s.label}</div>
            <div style={{ fontSize: 30, fontWeight: 800, color: s.tone }}>{s.value}</div>
            <div style={{ fontSize: 12, color: C.muted }}>{s.sub}</div>
          </>
        );
        if (!s.details) return <div key={s.label} style={tile}>{inside}</div>;
        const id = `stat-${i}`;
        return (
          <Fragment key={s.label}>
            <button type="button" popoverTarget={id} aria-haspopup="dialog" style={{ ...tile, textAlign: "left", color: "inherit", border: `1px solid ${C.rule}` }}>{inside}</button>
            <div id={id} popover="auto" className="pop" role="dialog" aria-label={s.label}>
              <CardHead title={s.label} action={<button type="button" popoverTarget={id} popoverTargetAction="hide" className="plain" style={{ ...button.plain, ...small }}>Close</button>} />
              {s.details.map((d, n) => <Line key={n} label={d.label}>{d.value}</Line>)}
              {s.details.length === 0 ? <div style={{ ...muted, fontSize: 14 }}>Nothing to show yet.</div> : null}
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}

function Needs({ items }: { items: Need[] }) {
  const open = items.filter((n) => n.count > 0);
  if (!open.length) return <div style={{ ...muted, fontSize: 14 }}>Nothing needs you right now.</div>;
  return (
    <>
      {open.map((n) => (
        <div key={n.title} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: `1px solid ${C.rule}` }}>
          <Tag tone={n.urgent ? "red" : "amber"}>{n.count}</Tag>
          <div style={{ flex: 1, minWidth: 0 }}>
            <b style={{ fontSize: 14 }}>{n.title}</b>
            <div style={{ fontSize: 12, color: C.muted }}>{n.sub}</div>
          </div>
          {n.href ? <Link href={n.href} className="plain" style={{ ...button.plain, ...small }}>{n.action}</Link> : <Later style={{ ...button.plain, ...small, ...off }}>{n.action}</Later>}
        </div>
      ))}
    </>
  );
}

function Table({ heads, rows, empty }: { heads: string[]; rows: { key: string; cells: ReactNode[] }[]; empty: string }) {
  return (
    <div className="scroll">
      <table className="t">
        <thead><tr>{heads.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => <tr key={r.key}>{r.cells.map((c, i) => <td key={i}>{c}</td>)}</tr>)}
          {rows.length === 0 ? <tr><td colSpan={heads.length} style={muted}>{empty}</td></tr> : null}
        </tbody>
      </table>
    </div>
  );
}

export function OverviewScreen({ dateLine, stats, needs, glance }: { dateLine: string; stats: Stat[]; needs: Need[]; glance: { label: string; count: number }[] }) {
  return (
    <Page title="Overview" sub={`${dateLine}. Here is how the platform is doing and what needs you.`}
      actions={<><Link href="/admin/assign" style={button.primary}>Assign cook</Link><Link href="/admin/today" className="plain" style={button.plain}>Operations today</Link></>}>
      <Stats items={stats} />
      <div style={row}>
        <div style={{ ...card, flex: "2 1 420px" }}>
          <CardHead title="Needs your attention" />
          <Needs items={needs} />
        </div>
        <div style={{ ...card, flex: "1 1 260px" }}>
          <CardHead title="Today at a glance" action={<Link href="/admin/today" className="plain" style={{ ...button.plain, ...small }}>View operations</Link>} />
          {glance.map((g) => <Line key={g.label} label={g.label}>{g.count}</Line>)}
        </div>
      </div>
    </Page>
  );
}

export function TodayScreen({ stats, visits, needs, alerts, limits }: { limits: { late: number; noShow: number }; stats: Stat[]; visits: VisitLine[]; needs: Need[]; alerts: { id: string; time: string; message: string }[] }) {
  return (
    <Page title="Operations today" sub="The whole platform at a glance: visits, cooks, queues and alerts." actions={<Later style={{ ...button.plain, ...off }}>Export day report</Later>}>
      <Stats items={stats} />
      <div style={row}>
        <div style={{ ...card, flex: "2 1 480px" }}>
          <CardHead title="Visits right now" />
          <Table heads={["Time", "Household", "Cook", "Cooking", "Status"]} empty="No visits today."
            rows={visits.map((v) => ({ key: v.id, cells: [v.time, <b key="h">{v.home}</b>, v.cook, v.cooking, <Tag key="s" tone={v.tone}>{v.status}</Tag>] }))} />
          <div style={note}>A visit is late {limits.late} minutes after its start and a no show after {limits.noShow} minutes, until the cook logs the meal.</div>
        </div>
        <div style={{ flex: "1 1 300px", display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={card}><CardHead title="Needs you now" /><Needs items={needs} /></div>
          <div style={card}>
            <CardHead title="Live alerts" />
            {alerts.map((a) => <div key={a.id} style={{ display: "flex", gap: 10, fontSize: 13, padding: "8px 0", borderBottom: `1px solid ${C.rule}` }}><span style={muted}>{a.time}</span><span>{a.message}</span></div>)}
            {alerts.length === 0 ? <div style={{ ...muted, fontSize: 14 }}>No open alerts.</div> : null}
          </div>
        </div>
      </div>
    </Page>
  );
}

export interface ComplaintLine { id: string; ref: string; type: string; home: string; issue: string; priority: "Safety" | "Normal"; sla: string }
export interface ComplaintDetail {
  id: string; heading: string; title: string; safety: boolean; lines: { label: string; value: string }[];
  detail: string; phone: string; cookId: string | null; inSafetyLog: boolean;
}
export interface ReportLine { id: string; heading: string; cook: string; phone: string; home: string; detail: string }

export function ComplaintsScreen({ tab, open, safety, rows, detail, reports, act }: {
  tab: "open" | "safety"; open: number; safety: number; rows: ComplaintLine[]; detail: ComplaintDetail | null; reports: ReportLine[];
  act: { safetyLog: Action; suspend: Action; close: Action; closeReport: Action };
}) {
  const link = (id: string) => `/admin/complaints?tab=${tab}&id=${id}`;
  return (
    <Page title="Complaints" sub="Take every complaint through to a resolution. Allergy reports come first.">
      <div style={row}>
        <div style={{ ...card, flex: "2 1 520px" }}>
          <CardHead title="Open complaints" action={
            <div style={{ display: "flex", gap: 8 }}>
              <ChipLink href="/admin/complaints" on={tab === "open"}>Open {open}</ChipLink>
              <Later style={{ ...button.plain, ...small, ...off }}>Mine</Later>
              <ChipLink href="/admin/complaints?tab=safety" on={tab === "safety"}>Safety {safety}</ChipLink>
            </div>} />
          <Table heads={["ID", "Type", "Household", "Issue", "Priority", "SLA"]} empty="No open complaints."
            rows={rows.map((r) => ({ key: r.id, cells: [<Link key="id" href={link(r.id)} scroll={false} style={{ color: C.ink, fontWeight: 700 }}>{r.ref}</Link>, r.type, r.home, r.issue, <Tag key="p" tone={r.priority === "Safety" ? "red" : "grey"}>{r.priority}</Tag>, r.sla] }))} />
        </div>
        {detail ? (
          <div key={detail.id} style={{ ...card, flex: "1 1 320px" }}>
            <div style={{ fontSize: 12, color: C.muted }}>{detail.heading}</div>
            <CardHead title={detail.title} action={detail.safety ? <Tag tone="red">Safety</Tag> : undefined} />
            {detail.lines.map((l) => <Line key={l.label} label={l.label}>{l.value}</Line>)}
            {detail.detail ? <div style={{ background: detail.safety ? "#FDECEA" : "#ECEEF3", borderRadius: 14, padding: "12px 14px", fontSize: 13, marginTop: 12 }}>{detail.detail}</div> : null}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
              {detail.phone ? <a href={`tel:${detail.phone}`} style={button.danger}>Call household {detail.phone}</a> : null}
              {detail.inSafetyLog ? <Tag tone="green">In the safety log</Tag> : (
                <ActionForm action={act.safetyLog} fields={{ complaintId: detail.id }}><button style={button.dark}>Add to safety log</button></ActionForm>
              )}
            </div>
            {detail.cookId ? (
              <ActionForm action={act.suspend} fields={{ complaintId: detail.id, cookId: detail.cookId }} style={{ marginTop: 12 }}>
                <input name="reason" required aria-label="Reason for suspending" placeholder="Reason for suspending" style={input} />
                <button className="plain" style={{ ...button.plain, marginTop: 8 }}>Suspend cook pending review</button>
              </ActionForm>
            ) : null}
            <ActionForm action={act.close} fields={{ complaintId: detail.id }} style={{ marginTop: 12 }}>
              <input name="note" required aria-label="Closing note" placeholder="What was done" style={input} />
              <button className="plain" style={{ ...button.plain, marginTop: 8 }}>Close complaint</button>
            </ActionForm>
          </div>
        ) : null}
      </div>
      <div style={card}>
        <CardHead title="Reports from cooks" />
        {reports.map((r) => (
          <div key={r.id} style={{ display: "flex", flexWrap: "wrap", gap: 16, padding: "12px 0", borderBottom: `1px solid ${C.rule}` }}>
            <div style={{ flex: "2 1 320px" }}>
              <div style={{ fontSize: 12, color: C.muted }}>{r.heading}</div>
              <b style={{ fontSize: 14 }}>{r.cook}{r.home ? ` · ${r.home}` : ""}</b>
              <div style={{ fontSize: 13 }}>{r.detail}</div>
              {r.phone ? <a href={`tel:${r.phone}`} style={{ fontSize: 13, color: C.green }}>{r.phone}</a> : null}
            </div>
            <ActionForm action={act.closeReport} fields={{ reportId: r.id }} style={{ flex: "1 1 240px" }}>
              <input name="note" required aria-label="Closing note" placeholder="What was done" style={input} />
              <button className="plain" style={{ ...button.plain, ...small, marginTop: 8 }}>Close report</button>
            </ActionForm>
          </div>
        ))}
        {reports.length === 0 ? <div style={{ ...muted, fontSize: 14 }}>No open reports.</div> : null}
      </div>
    </Page>
  );
}

export function SafetyScreen({ stats, days, blocks, views }: {
  stats: Stat[]; days: 1 | 7 | 30;
  blocks: { id: string; time: string; rule: string; home: string; what: string; blocked: boolean }[];
  views: { id: string; time: string; who: string; role: string; home: string; reason: string }[] | null;
}) {
  return (
    <Page title="Safety log" sub="Everything the safety rules stopped and everyone who saw health data.">
      <Stats items={stats} />
      <div style={card}>
        <CardHead title="Rule-engine blocks" action={
          <div style={{ display: "flex", gap: 8 }}>
            {([[1, "Today"], [7, "7 days"], [30, "30 days"]] as const).map(([n, label]) => <ChipLink key={n} href={`/admin/safety?days=${n}`} on={days === n}>{label}</ChipLink>)}
          </div>} />
        <Table heads={["Time", "Rule", "Plan", "What was blocked", "Action"]} empty="Nothing was blocked in this period."
          rows={blocks.map((b) => ({ key: b.id, cells: [b.time, b.rule, b.home, b.what, <Tag key="a" tone={b.blocked ? "red" : "amber"}>{b.blocked ? "Blocked" : "Extra checks"}</Tag>] }))} />
      </div>
      <div style={card}>
        <CardHead title="Health-data audit log" action={<Later style={{ ...button.plain, ...small, ...off }}>Export</Later>} />
        {views ? (
          <Table heads={["Time", "Who", "Role", "Customer", "Reason"]} empty="Nobody has opened health data in the last 30 days."
            rows={views.map((v) => ({ key: v.id, cells: [v.time, v.who, v.role, v.home, v.reason] }))} />
        ) : <div style={{ ...muted, fontSize: 14 }}>Only a super admin can see who opened health data.</div>}
        <div style={note}>Entries cannot be edited or deleted. Review them every week.</div>
      </div>
    </Page>
  );
}

export function PlansScreen({ plans, allergies }: { plans: { id: string; plan: string; home: string; why: string }[]; allergies?: ReactNode }) {
  return (
    <Page title="AI monitoring" sub="Plans flagged for extra checks. A plan reaches the customer only after it is approved here.">
      <div style={card}>
        <CardHead title="Flagged plans" action={<Later style={{ ...button.plain, ...small, ...off }}>Open AI configuration</Later>} />
        <Table heads={["Plan", "Household", "Why flagged", "Status"]} empty="No plans are waiting for review."
          rows={plans.map((p) => ({ key: p.id, cells: [<b key="p">{p.plan}</b>, p.home, p.why, <Link key="r" href={`/admin/plans/${p.id}`} className="plain" style={{ ...button.plain, ...small }}>Review</Link>] }))} />
        <div style={note}>Weekly figures and charts are not available yet.</div>
      </div>
      {allergies}
    </Page>
  );
}

export interface PlanDetail {
  planId: string; title: string; sub: string; changedAt: string; reasons: string[];
  people: { name: string; lines: { label: string; value: string }[] }[];
  meals: { key: string; day: string; meal: string; dish: string; amounts: string; servings: string }[];
  flags: string[];
  recommendation: Recommendation;
  /** Written by the AI model, not checked (spec 020). */
  aiNotes: string[];
}

const VERDICT = {
  good: { tone: "green", tag: "Looks good", text: "The plan is close to each person's targets and no rule blocked it." },
  changes: { tone: "red", tag: "Needs changes", text: "Change these before approving:" },
  check: { tone: "amber", tag: "Check by hand", text: "No change found by the rules, but look at these first:" },
} as const;

function Advice({ advice }: { advice: Recommendation }) {
  const v = VERDICT[advice.verdict];
  return (
    <div style={card}>
      <CardHead title="AI recommendation" action={<Tag tone={v.tone}>{v.tag}</Tag>} />
      <div style={{ fontSize: 14 }}>{v.text}</div>
      {[...advice.changes, ...advice.byHand].map((c) => <div key={c} style={{ fontSize: 14, padding: "6px 0", borderBottom: `1px solid ${C.rule}` }}>{c}</div>)}
      <div style={note}>Worked out by the app&rsquo;s target and safety rules, not by a language model. You decide.</div>
    </div>
  );
}

export function PlanReviewScreen({ plan, decide }: { plan: PlanDetail; decide: Action }) {
  return (
    <Page title={plan.title} sub={plan.sub} actions={<Link href="/admin/plans" className="plain" style={button.plain}>Back to flagged plans</Link>}>
      <div style={row}>
        <div style={{ flex: "2 1 460px", minWidth: 0, display: "flex", flexDirection: "column", gap: 20 }}>
          <Advice advice={plan.recommendation} />
          <div style={card}>
            <CardHead title="Meals" />
            <Table heads={["Day", "Meal", "Dish", "In one serving", "Each person gets"]} empty="This plan has no meals." rows={plan.meals.map((m) => ({ key: m.key, cells: [m.day, m.meal, m.dish, m.amounts, m.servings] }))} />
          </div>
          <div style={card}>
            <CardHead title="Why it was flagged" />
            {[...plan.reasons, ...plan.flags].map((r, i) => <div key={i} style={{ fontSize: 14, padding: "6px 0", borderBottom: `1px solid ${C.rule}` }}>{r}</div>)}
            {plan.reasons.length + plan.flags.length === 0 ? <div style={{ ...muted, fontSize: 14 }}>No reason was recorded.</div> : null}
          </div>
          {plan.aiNotes.length > 0 ? (
            <div style={card}>
              <CardHead title="Notes from AI, not checked" />
              {plan.aiNotes.map((n, i) => <div key={i} style={{ fontSize: 14, padding: "6px 0", borderBottom: `1px solid ${C.rule}` }}>{n}</div>)}
            </div>
          ) : null}
        </div>
        <div style={{ flex: "1 1 300px", display: "flex", flexDirection: "column", gap: 20 }}>
          {plan.people.map((p) => (
            <div key={p.name} style={card}>
              <CardHead title={p.name} />
              {p.lines.map((l) => <Line key={l.label} label={l.label}>{l.value}</Line>)}
            </div>
          ))}
          <div style={card}>
            <CardHead title="Your decision" />
            <ActionForm action={decide} fields={{ planId: plan.planId, seen: plan.changedAt }}>
              <input name="notes" aria-label="Note" placeholder="Note (needed to reject)" style={input} />
              <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                <button name="decision" value="approved" style={button.primary}>Approve plan</button>
                <button name="decision" value="rejected" style={button.danger}>Reject plan</button>
              </div>
            </ActionForm>
            <div style={note}>Opening this plan was written to the health-data audit log.</div>
          </div>
        </div>
      </div>
    </Page>
  );
}
