import type { CSSProperties } from "react";
import { ActionForm, type Action } from "./action-form";
import { Avatar, button, C, card, CardHead, ChipLink, input, Later, note, Page, small, Tag, type Tone } from "./ui";

const muted: CSSProperties = { color: C.muted, fontSize: 14 };
const rowLine: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 16, padding: "14px 0", borderBottom: `1px solid ${C.rule}`, alignItems: "flex-start" };
const inline: CSSProperties = { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" };

export interface OpenVisit { key: string; leaveId: string; assignmentId: string; title: string; sub: string; spare: { id: string; name: string }[] }
export interface LeaveLine { id: string; cook: string; dates: string; detail: string; status: { label: string; tone: Tone }; waiting: boolean }

const half: CSSProperties = { ...card, alignSelf: "flex-start", minWidth: 0 };
const itemRule: CSSProperties = { padding: "14px 0", borderBottom: `1px solid ${C.rule}` };
const PICK = ".pick{position:relative;cursor:pointer}.pick input{position:absolute;opacity:0}.pick:has(input:checked){background:#0F1020;color:#fff;border-color:#0F1020}.pick:has(input:focus-visible){outline:2px solid #5EA318;outline-offset:2px}";

export function LeaveScreen({ rows, open, sorted, decide, cover }: { rows: LeaveLine[]; open: OpenVisit[]; sorted: number; decide: Action; cover: Action }) {
  return (
    <Page title="Leave and replacement" sub="Approve leave and make sure every visit still has a cook.">
      <style>{PICK}</style>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 20 }}>
        <div style={{ ...half, flex: "1 1 320px" }}>
          <CardHead title="Leave requests" />
          {rows.map((l) => (
            <div key={l.id} style={itemRule}>
              <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <Avatar name={l.cook} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ fontSize: 14 }}>{l.cook}</b>
                  <div style={{ fontSize: 14 }}>{l.dates}</div>
                  <div style={{ fontSize: 12, color: C.muted }}>{l.detail}</div>
                </div>
                {l.waiting ? null : <Tag tone={l.status.tone}>{l.status.label}</Tag>}
              </div>
              {l.waiting ? (
                <ActionForm action={decide} fields={{ leaveId: l.id }} style={{ marginTop: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <button name="decision" value="decline" className="plain" style={{ ...button.plain, ...small }}>Decline</button>
                    <button name="decision" value="approve" style={{ ...button.primary, ...small }}>Approve</button>
                  </div>
                </ActionForm>
              ) : null}
            </div>
          ))}
          {rows.length === 0 ? <div style={muted}>No leave requests for today or later.</div> : null}
          <div style={note}>Approving leave marks her visits as needing a cook. Nothing is sent to customers until you pick a replacement.</div>
        </div>
        <div style={{ ...half, flex: "1.4 1 380px" }}>
          <CardHead title="Visits that need a cook" action={<div style={inline}><Tag tone="green">{sorted} sorted</Tag><Tag tone="red">{open.length} open</Tag></div>} />
          {open.map((v) => (
            <div key={v.key} style={itemRule}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <div>
                  <b style={{ fontSize: 16 }}>{v.title}</b>
                  <div style={{ fontSize: 12, color: C.muted }}>{v.sub}</div>
                </div>
                <div><Tag tone="red">No cook yet</Tag></div>
              </div>
              {v.spare.length ? (
                <ActionForm action={cover} fields={{ leaveId: v.leaveId, assignmentId: v.assignmentId }} style={{ marginTop: 8 }}>
                  <div style={{ fontSize: 12, color: C.muted, marginBottom: 6 }}>Free that day</div>
                  <div style={{ ...inline, justifyContent: "space-between" }}>
                    <div style={inline} role="radiogroup" aria-label="Replacement cook">
                      {v.spare.map((c) => (
                        <label key={c.id} className="pick plain" style={{ ...button.plain, ...small }}>
                          <input type="radio" name="cookId" value={c.id} required />{c.name}
                        </label>
                      ))}
                    </div>
                    <button style={{ ...button.primary, ...small }}>Assign replacement</button>
                  </div>
                </ActionForm>
              ) : <div style={{ ...muted, marginTop: 8 }}>No cook is free that day.</div>}
            </div>
          ))}
          {open.length === 0 ? <div style={muted}>Every visit has a cook.</div> : null}
          <div style={note}>The replacement covers that day only. Health details stay hidden from them.</div>
        </div>
      </div>
    </Page>
  );
}

export interface PayLine { cookId: string; cook: string; area: string; visits: number; amount: string; status: { label: string; tone: Tone }; payoutId: string | null; canRecord: boolean; canMarkPaid: boolean }

export function PayoutsScreen({ week, title, previous, next, rate, firstRate, rows, tiles, superAdmin, today, act }: {
  week: string; title: string; previous: string; next: string | null; rate: string; firstRate: boolean; rows: PayLine[];
  tiles: { label: string; value: string; sub: string }[]; superAdmin: boolean; today: string; act: { record: Action; recordAll: Action; paid: Action; rate: Action };
}) {
  return (
    <Page title="Cook payouts" sub="Review and approve what each cook is paid this week.">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        {tiles.map((t) => (
          <div key={t.label} style={{ ...card, flex: "1 1 160px", borderRadius: 18, padding: 16 }}>
            <div style={{ fontSize: 12, color: C.muted, fontWeight: 600 }}>{t.label}</div>
            <div style={{ fontSize: t.label === "Week" ? 24 : 30, fontWeight: 800 }}>{t.value}</div>
            <div style={{ fontSize: 12, color: C.muted }}>{t.sub}</div>
          </div>
        ))}
      </div>
      <div style={card}>
        <CardHead title={title} action={
          <div style={inline}>
            <ChipLink href={`/admin/payouts?week=${previous}`} on={false}>‹ Previous week</ChipLink>
            {next ? <ChipLink href={`/admin/payouts?week=${next}`} on={false}>Next week ›</ChipLink> : null}
            <Later style={{ ...button.plain, ...small }}>Export</Later>
            {superAdmin && rows.some((r) => r.canRecord) ? (
              <ActionForm action={act.recordAll} fields={{ week }}><button style={{ ...button.primary, ...small }}>Approve all ready</button></ActionForm>
            ) : null}
          </div>} />
        <div className="scroll">
          <table className="t">
            <thead><tr><th>Cook</th><th>Visits</th><th>Hours</th><th>Earned</th><th>Adjustments</th><th>Net</th><th>Status</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.cookId}>
                  <td>
                    <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                      <Avatar name={r.cook} />
                      <div><b>{r.cook}</b><div style={{ fontSize: 12, color: C.muted }}>{r.area}</div></div>
                    </div>
                  </td>
                  <td>{r.visits}</td>
                  <td>—</td>
                  <td>{r.amount}</td>
                  <td>—</td>
                  <td>{r.amount}</td>
                  <td>
                    <div style={inline}>
                      <Tag tone={r.status.tone}>{r.status.label}</Tag>
                      {superAdmin && r.canRecord ? (
                        <ActionForm action={act.record} fields={{ cookId: r.cookId, week }}><button className="plain" style={{ ...button.plain, ...small }}>Approve</button></ActionForm>
                      ) : superAdmin && r.canMarkPaid && r.payoutId ? (
                        <ActionForm action={act.paid} fields={{ payoutId: r.payoutId }}><button className="plain" style={{ ...button.plain, ...small }}>Mark paid</button></ActionForm>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 ? <tr><td colSpan={7} style={muted}>No served visits this week.</td></tr> : null}
            </tbody>
          </table>
        </div>
        <div style={note}>Pay is set per visit. Hours, adjustments and holds are not recorded yet. No money moves through MyMeal: approving records what is to be paid outside it.</div>
      </div>
      <div style={card}>
        <CardHead title="Pay per visit" />
        <div style={muted}>Current rate: <b style={{ color: C.ink }}>{rate}</b></div>
        {superAdmin ? (
          <ActionForm action={act.rate} style={{ marginTop: 12 }}>
            <div style={inline}>
              <input name="rupees" type="number" min="1" max="100000" step="1" required aria-label="Rupees per visit" placeholder="₹ per visit" style={{ ...input, width: 160 }} />
              <input name="from" type="date" required min={firstRate ? undefined : today} defaultValue={today} aria-label="Starts on" style={{ ...input, width: 180 }} />
              <button className="plain" style={button.plain}>Set rate</button>
            </div>
            {firstRate ? <div style={note}>The first rate can start on an earlier date, to pay visits already served. After that, a new rate starts today or later.</div> : null}
          </ActionForm>
        ) : <div style={note}>Only a super admin can set pay or approve a payout.</div>}
      </div>
    </Page>
  );
}

export interface ChangeLine { id: string; home: string; cook: string; reason: string; asked: string }

export function ChangesScreen({ rows, decide }: { rows: ChangeLine[]; decide: Action }) {
  return (
    <Page title="Cook change requests" sub="Customers asked, you decide. After approving, give the home its new cook.">
      <div style={card}>
        {rows.map((r) => (
          <div key={r.id} style={rowLine}>
            <div style={{ flex: "2 1 300px" }}>
              <b style={{ fontSize: 15 }}>{r.home}</b>
              <div style={{ fontSize: 13, color: C.muted }}>Cook: {r.cook} · asked {r.asked}</div>
              <div style={{ fontSize: 14, marginTop: 6 }}>{r.reason}</div>
            </div>
            <ActionForm action={decide} fields={{ requestId: r.id }} style={{ flex: "1 1 280px" }}>
              <input name="reason" required aria-label="Reason" placeholder="Reason, sent to the customer" style={input} />
              <div style={{ ...inline, marginTop: 8 }}>
                <button name="decision" value="approve" style={{ ...button.primary, ...small }}>Approve</button>
                <button name="decision" value="decline" style={{ ...button.danger, ...small }}>Decline</button>
              </div>
            </ActionForm>
          </div>
        ))}
        {rows.length === 0 ? <div style={muted}>No open requests.</div> : null}
      </div>
    </Page>
  );
}

/** The documents a cook uploaded, and for an approved applicant the step that makes their account. */
export function CookExtras({ documents, account }: {
  documents: { id: string; label: string; added: string }[];
  account: { cookId: string; name: string; action: Action } | null;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 16 }}>
      <div>
        <b style={{ fontSize: 14 }}>Uploaded documents</b>
        {documents.map((d) => (
          <div key={d.id} style={{ ...inline, justifyContent: "space-between", padding: "8px 0", borderBottom: `1px solid ${C.rule}` }}>
            <span style={{ fontSize: 14 }}>{d.label} <span style={{ color: C.muted, fontSize: 12 }}>· {d.added}</span></span>
            <a href={`/admin/files/${d.id}`} target="_blank" rel="noreferrer" className="plain" style={{ ...button.plain, ...small }}>Open</a>
          </div>
        ))}
        {documents.length === 0 ? <div style={muted}>Nothing uploaded.</div> : <div style={note}>Each opening is written to the audit log. The link lasts five minutes.</div>}
      </div>
      {account ? (
        <ActionForm action={account.action} fields={{ cookId: account.cookId }}>
          <b style={{ fontSize: 14 }}>Create the cook account</b>
          <input name="name" required maxLength={40} defaultValue={account.name} aria-label="Sign-in name" style={{ ...input, marginTop: 8 }} />
          <input name="pin" required inputMode="numeric" pattern="[0-9]{4}" maxLength={4} aria-label="4-digit PIN" placeholder="4-digit PIN" style={{ ...input, marginTop: 8 }} />
          <button style={{ ...button.primary, marginTop: 8 }}>Create account</button>
        </ActionForm>
      ) : null}
    </div>
  );
}
