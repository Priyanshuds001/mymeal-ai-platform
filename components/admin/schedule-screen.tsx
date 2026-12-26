import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import type { mealPanel, scheduleView, ScheduleCell, ScheduleRowView } from "@/lib/admin/screens/views";
import { capital } from "@/lib/admin/screens/format";
import { ActionForm, type Action } from "./action-form";
import { button, C, card, CardHead, Line, Page, Tag, tagStyle } from "./ui";

const cellStyle = (tone: "green" | "red" | "grey" | "amber"): CSSProperties => ({ ...tagStyle(tone), display: "inline-block", fontWeight: 700 });
const empty: CSSProperties = { display: "inline-block", border: "1.5px dashed #B3B8CB", borderRadius: 10, padding: "3px 10px", fontSize: 12, color: C.muted };
const nav: CSSProperties = { ...button.plain, height: 36 };

function Cell({ row, cell, weekStart }: { row: ScheduleRowView; cell: ScheduleCell; weekStart: string }) {
  if (cell.state === "unassigned" && cell.label !== "Assign") return <span aria-label="No cook was booked" style={{ color: C.muted }}>{cell.label}</span>;
  if (cell.state === "unassigned") {
    return <Link href={`/admin/schedule?week=${weekStart}&assign=1&home=${row.householdId}&meal=${row.meal}&day=${cell.date}`} style={empty}>Assign</Link>;
  }
  const tone = cell.state === "logged" ? "green" : cell.state === "missed" ? "red" : cell.state === "waiting" || cell.state === "held" ? "amber" : "grey";
  return <Link href={`/admin/schedule?week=${weekStart}&home=${row.householdId}&meal=${row.meal}&day=${cell.date}`} scroll={false} style={cellStyle(tone)}>{cell.label}</Link>;
}

export function ScheduleScreen({ view, panel, changeDay, dialog }: {
  view: ReturnType<typeof scheduleView>;
  panel: ReturnType<typeof mealPanel>;
  changeDay: Action;
  dialog: ReactNode;
}) {
  const assignHref = `/admin/schedule?week=${view.weekStart}&assign=1`;
  return (
    <Page title="Schedule" sub="Every home and meal for the week: who cooks, and what was logged or missed." actions={<Link href={assignHref} style={button.primary}>+ Assign a cook</Link>}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <Link href={`/admin/schedule?week=${view.previous}`} style={nav}>‹ Previous week</Link>
        <b style={{ fontSize: 15 }}>{view.label}</b>
        <Link href={`/admin/schedule?week=${view.next}`} style={nav}>Next week ›</Link>
        <Link href="/admin/schedule" style={{ ...button.dark, height: 36 }}>This week</Link>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: C.muted, display: "flex", flexWrap: "wrap", gap: 6 }}><Tag tone="green">✓ logged</Tag> <Tag tone="red">Missed</Tag> <Tag tone="amber">Asked, no reply yet, or on hold</Tag> <Tag>Upcoming</Tag></span>
      </div>
      <div style={card}>
        <div className="scroll" tabIndex={0} role="region" aria-label="Table, scrolls sideways">
          <table className="t">
            <thead>
              <tr>
                <th>Home and meal</th>
                {view.days.map((d) => <th key={d.date} style={{ textAlign: "center", ...(d.today ? { background: "#EAF4D9", color: "#3F7A0A" } : null) }}>{d.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {view.rows.map((row) => (
                <tr key={`${row.householdId}-${row.meal}`}>
                  <td><b>{row.home}</b> <span style={{ color: C.muted, fontSize: 12 }}>{capital(row.meal)}</span></td>
                  {row.cells.map((cell) => <td key={cell.date} style={{ textAlign: "center" }}><Cell row={row} cell={cell} weekStart={view.weekStart} /></td>)}
                </tr>
              ))}
              {view.rows.length === 0 ? <tr><td colSpan={8} style={{ color: C.muted }}>No homes yet.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 20 }}>
        {panel ? (
          <div style={{ ...card, flex: "1 1 420px", alignSelf: "flex-start" }}>
            <CardHead title={panel.title} />
            <Line label="Cook">{panel.cook}</Line>
            <Line label="Status">{panel.status}</Line>
            <Line label="What was made">{panel.made}</Line>
            {panel.others.length && panel.assignmentId ? (
              <ActionForm action={changeDay} fields={{ assignmentId: panel.assignmentId, day: panel.date }}>
                <div style={{ marginTop: 12, fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Change the cook for this day only</div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {panel.others.map((c) => <label key={c.id} className="chip"><input type="radio" name="cookId" value={c.id} required />{c.name}</label>)}
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                  <button type="submit" style={button.primary}>Save for this day</button>
                </div>
              </ActionForm>
            ) : null}
          </div>
        ) : null}
        <div style={{ ...card, flex: "1 1 300px", alignSelf: "flex-start" }}>
          <CardHead title="Empty meals" />
          <div style={{ fontSize: 13, lineHeight: 1.5 }}>
            {view.emptyCount === 1 ? "1 meal this week has no cook." : `${view.emptyCount} meals this week have no cook.`} Tap Assign on any empty cell or use + Assign a cook.
          </div>
          <div style={{ marginTop: 12 }}><Link href={assignHref} style={button.primary}>+ Assign a cook</Link></div>
        </div>
      </div>
      {dialog}
    </Page>
  );
}
