import type { CSSProperties } from "react";
import { C, card, ChipLink, Page, Tag } from "./ui";

/** Spec 025. The design has no board for this page, so it uses the parts of the other admin lists. */
export interface VisitNote {
  id: string; home: string; cook: string; when: string;
  unchecked: string[];
  leftovers: { dish: string; portion: number; person: string | null }[];
}

const rowLine: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 16, padding: "14px 0", borderBottom: `1px solid ${C.rule}`, alignItems: "flex-start" };
const label: CSSProperties = { fontSize: 12, color: C.muted, marginBottom: 6 };

export function VisitNotesScreen({ days, rows }: { days: 7 | 30; rows: VisitNote[] }) {
  return (
    <Page
      title="Visit notes"
      sub="Dishes a cook made that were not safety checked, and food left over."
      actions={<><ChipLink href="/admin/visit-notes" on={days === 7}>Last 7 days</ChipLink><ChipLink href="/admin/visit-notes?days=30" on={days === 30}>Last 30 days</ChipLink></>}
    >
      <div style={card}>
        {rows.map((r) => (
          <div key={r.id} style={rowLine}>
            <div style={{ flex: "1 1 220px" }}>
              <b style={{ fontSize: 15 }}>{r.home}</b>
              <div style={{ fontSize: 13, color: C.muted }}>{r.when} · cook: {r.cook}</div>
            </div>
            <div style={{ flex: "1 1 220px" }}>
              <div style={label}>Not safety checked</div>
              {r.unchecked.length ? <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{r.unchecked.map((d, i) => <Tag key={i} tone="red">{d}</Tag>)}</div> : <div style={{ fontSize: 14 }}>None</div>}
            </div>
            <div style={{ flex: "1 1 260px" }}>
              <div style={label}>Leftovers</div>
              {r.leftovers.map((l, i) => <div key={i} style={{ fontSize: 14 }}>{l.dish} · {l.portion} portion · {l.person ?? "Not sure"}</div>)}
              {r.leftovers.length ? null : <div style={{ fontSize: 14 }}>None</div>}
            </div>
          </div>
        ))}
        {rows.length === 0 ? <div style={{ color: C.muted, fontSize: 14 }}>No unchecked dishes or leftovers in the last {days} days.</div> : null}
      </div>
    </Page>
  );
}
