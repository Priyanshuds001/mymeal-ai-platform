import Link from "next/link";
import { ActionForm, type Action } from "./action-form";
import { Avatar, button, C, card, CardHead, note, Page, small, Tag, type Tone } from "./ui";

export interface PerformanceRow { id: string; name: string; area: string; onTime: string; rating: string; declined: string; issues: number; flag: string | null }
export interface AttentionCard { cookId: string; name: string; area: string; flag: "Act now" | "Review"; reasons: string }

const FLAG_TONE: Record<string, Tone> = { "Act now": "red", Review: "amber", Watch: "amber", Top: "green", Good: "green" };

export function PerformanceScreen({ tiles, rows, attention, send }: {
  tiles: { label: string; value: string; sub: string }[]; rows: PerformanceRow[]; attention: AttentionCard[]; send: Action;
}) {
  return (
    <Page title="Cook performance" sub="Who is doing well, who needs help, and who needs action.">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        {tiles.map((t) => (
          <div key={t.label} style={{ ...card, flex: "1 1 160px", borderRadius: 18, padding: 16 }}>
            <div style={{ fontSize: 12, color: C.muted, fontWeight: 600 }}>{t.label}</div>
            <div style={{ fontSize: 30, fontWeight: 800 }}>{t.value}</div>
            <div style={{ fontSize: 12, color: C.muted }}>{t.sub}</div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
        <div style={{ ...card, flex: "3 1 560px", minWidth: 0 }}>
          <CardHead title="All cooks" action={<span style={{ ...button.dark, ...small }}>Last 30 days</span>} />
          <div className="scroll">
            <table className="t">
              <thead><tr><th>Cook</th><th>On time</th><th>Rating</th><th>Declined</th><th>Hygiene</th><th>Issues</th><th>Flag</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/admin/cooks/${r.id}`} style={{ display: "flex", gap: 10, alignItems: "center", color: "inherit", textDecoration: "none" }}>
                        <Avatar name={r.name} />
                        <span><b>{r.name}</b><span style={{ display: "block", fontSize: 12, color: C.muted }}>{r.area}</span></span>
                      </Link>
                    </td>
                    <td>{r.onTime}</td>
                    <td>{r.rating}</td>
                    <td>{r.declined}</td>
                    <td>—</td>
                    <td>{r.issues}</td>
                    <td>{r.flag ? <Tag tone={FLAG_TONE[r.flag]}>{r.flag}</Tag> : "-"}</td>
                  </tr>
                ))}
                {rows.length === 0 ? <tr><td colSpan={7} style={{ color: C.muted }}>No approved cooks yet.</td></tr> : null}
              </tbody>
            </table>
          </div>
          <div style={note}>A cook with fewer than 5 visits has no flag unless there is a safety complaint. Hygiene checks are not sent by the cook app yet.</div>
        </div>
        <div style={{ ...card, flex: "1 1 300px", minWidth: 0 }}>
          <CardHead title="Needs attention" />
          {attention.length === 0 ? <div style={{ color: C.muted, fontSize: 14 }}>No one needs attention.</div> : null}
          {attention.map((a) => (
            <div key={a.cookId} style={{ borderRadius: 16, padding: 14, marginBottom: 10, background: a.flag === "Act now" ? "#FDECEA" : "#FFF1D6" }}>
              <b style={{ fontSize: 14 }}>{[a.name, a.area].filter(Boolean).join(" · ")}</b>
              <div style={{ fontSize: 13, margin: "4px 0 10px" }}>{a.reasons}</div>
              <ActionForm action={send} fields={{ cookId: a.cookId, kind: a.flag === "Act now" ? "warning" : "tips" }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {a.flag === "Act now" ? <Link href="/admin/complaints" className="plain" style={{ ...button.plain, ...small }}>Open complaints</Link> : null}
                  <button style={{ ...(a.flag === "Act now" ? button.dark : button.plain), ...small }}>{a.flag === "Act now" ? "Send warning" : "Send tips"}</button>
                </div>
              </ActionForm>
            </div>
          ))}
        </div>
      </div>
    </Page>
  );
}
