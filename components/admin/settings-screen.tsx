import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { areaStatus, type AreaState, type SettingsTab } from "@/lib/admin/settings";
import { formatRupees, KIND_LABEL, KINDS, type BillingKind } from "@/lib/billing/plans";
import { ActionForm, type Action } from "./action-form";
import { Avatar, button, C, card, CardHead, fieldLabel, input, Later, Line, note, Page, small, Tag } from "./ui";

export interface SettingsData {
  areas: { id: string; name: string; pins: string[]; capacity: number; status: AreaState; cooks: number }[];
  rules: { late: number; noShow: number };
  prices: { kind: BillingKind; pricePaise: number; active: boolean }[];
  trialDays: number;
  consent: { accepted: number; people: number };
  requests: { code: string; home: string; kind: "export" | "delete"; askedAt: string }[];
}

const TITLES: Record<SettingsTab, [string, string]> = {
  areas: ["Settings", "Where the platform is open, what it costs and the rules everyone follows."],
  notifications: ["Settings: Notifications", "Who is told what, on which channel, and when."],
  languages: ["Settings: Languages", "Which languages people can use across the apps and messages."],
  terms: ["Settings: Terms and privacy", "The legal texts people agree to, and how their data is handled."],
};
const TABS: [string, string, SettingsTab | null][] = [
  ["Service areas", "/admin/settings", "areas"], ["Plans and pricing", "/admin/settings#plans", null], ["Visit rules", "/admin/settings#rules", null],
  ["Notifications", "/admin/settings?tab=notifications", "notifications"], ["Languages", "/admin/settings?tab=languages", "languages"],
  ["Terms and privacy", "/admin/settings?tab=terms", "terms"],
];
const PER: Record<BillingKind, string> = { daily: "a day", weekly: "a week", monthly: "a month" };

const smallInput: CSSProperties = { ...input, width: 90, height: 34, textAlign: "right" };
const plainSmall: CSSProperties = { ...button.plain, ...small };

function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <div className="scroll">
      <table className="t">
        <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** A switch that only shows how things are; nothing on this screen can change it. */
const Shown = ({ on, label }: { on: boolean; label: string }) => <input type="checkbox" role="switch" className="sw" checked={on} disabled readOnly aria-label={label} />;

export function SettingsScreen({ tab, data, editing, consentVersion, onSave, onArea, onPrices }: {
  tab: SettingsTab; data: SettingsData; editing: string | undefined; consentVersion: string; onSave: Action; onArea: Action; onPrices: Action;
}) {
  const [title, sub] = TITLES[tab];
  return (
    <Page title={title} sub={sub}
      actions={tab === "areas" ? <button type="submit" form="settings" style={button.dark}>Save changes</button> : <Later style={button.dark}>Save changes</Later>}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
        <nav aria-label="Settings sections" style={{ ...card, flex: "0 1 220px", padding: 14, display: "flex", flexDirection: "column", gap: 4 }}>
          {TABS.map(([label, href, key]) => (
            <Link key={href} href={href} aria-current={key === tab ? "page" : undefined}
              style={{ padding: "8px 10px", borderRadius: 10, fontSize: 14, fontWeight: key === tab ? 700 : 500, color: C.ink, background: key === tab ? "#EAF4D9" : "transparent" }}>
              {label}
            </Link>
          ))}
        </nav>
        <div style={{ flex: "999 1 560px", minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }}>
          {tab === "areas" ? <Areas data={data} editing={editing} onSave={onSave} onArea={onArea} onPrices={onPrices} />
            : tab === "notifications" ? <Notifications late={data.rules.late} />
            : tab === "languages" ? <Languages />
            : <Terms data={data} consentVersion={consentVersion} />}
        </div>
      </div>
    </Page>
  );
}

function Areas({ data, editing, onSave, onArea, onPrices }: { data: SettingsData; editing: string | undefined; onSave: Action; onArea: Action; onPrices: Action }) {
  const area = data.areas.find((a) => a.id === editing);
  const price = (kind: BillingKind) => data.prices.find((p) => p.kind === kind);
  return (
    <>
      {/* "Save changes" and the switches and limits below belong to this form */}
      <ActionForm id="settings" action={onSave}>{null}</ActionForm>
      <section style={card}>
        <CardHead title="Service areas" action={<Link href="/admin/settings?edit=new" style={{ ...button.primary, ...small }}>Add an area</Link>} />
        {editing === "new" || area ? (
          <ActionForm key={editing} action={onArea} fields={{ id: area?.id ?? "" }} style={{ marginBottom: 14 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}>
              <label style={{ flex: "1 1 160px" }}><span style={fieldLabel}>Area</span><input name="name" required maxLength={60} defaultValue={area?.name} style={input} /></label>
              <label style={{ flex: "2 1 200px" }}><span style={fieldLabel}>Pin codes, separated by commas</span><input name="pins" defaultValue={area?.pins.join(", ")} style={input} /></label>
              <label style={{ flex: "0 1 110px" }}><span style={fieldLabel}>Cook capacity</span><input name="capacity" type="number" min={0} max={1000} required defaultValue={area?.capacity ?? 0} style={input} /></label>
              <label style={{ flex: "0 1 150px" }}><span style={fieldLabel}>Status</span>
                <select name="status" defaultValue={area?.status ?? "not_launched"} style={input}>
                  <option value="open">Open</option><option value="waitlist">Waitlist</option><option value="not_launched">Not launched</option>
                </select>
              </label>
              <button type="submit" style={button.primary}>Save area</button>
              <Link href="/admin/settings" className="plain" style={button.plain}>Cancel</Link>
            </div>
          </ActionForm>
        ) : null}
        <Table head={["Area", "Pin codes", "Cook capacity", "Open to new homes", "Status"]}>
          {data.areas.map((a) => {
            const status = areaStatus(a);
            return (
              <tr key={a.id}>
                <td><Link href={`/admin/settings?edit=${a.id}`} style={{ color: C.ink, textDecoration: "underline" }}>{a.name}</Link></td>
                <td>{a.pins.join(", ") || "—"}</td>
                <td>{a.cooks} of {a.capacity} cooks</td>
                <td>
                  <input form="settings" type="hidden" name="area" value={a.id} />
                  <input key={a.status} form="settings" type="checkbox" role="switch" className="sw" name="open" value={a.id} defaultChecked={a.status === "open"} aria-label={`${a.name} is open to new homes`} />
                </td>
                <td><Tag tone={status.tone}>{status.label}</Tag></td>
              </tr>
            );
          })}
          {data.areas.length === 0 ? <tr><td colSpan={5} style={{ color: C.muted }}>No area added yet.</td></tr> : null}
        </Table>
        <div style={note}>Cooks are counted from those who list the area. Sign-up does not check areas or keep a waitlist yet.</div>
      </section>

      <section id="rules" style={card}>
        <CardHead title="Visit rules" />
        <Line label="Visit windows">Set on each booking</Line>
        <Line label="Decline reply time for a cook">No limit yet</Line>
        <Line label="Late alert to admin after">
          <input form="settings" name="late" type="number" min={5} max={60} required defaultValue={data.rules.late} aria-label="Late after, in minutes" style={smallInput} /> min
        </Line>
        <Line label="No show after">
          <input form="settings" name="noShow" type="number" min={10} max={240} required defaultValue={data.rules.noShow} aria-label="No show after, in minutes" style={smallInput} /> min
        </Line>
        <Line label="Cook leave notice">No minimum yet</Line>
        <div style={note}>Operations today uses both limits and the on-time figures use the late limit. No message is sent when a visit is late.</div>
      </section>

      <section id="plans" style={card}>
        <CardHead title="Plans and pricing" action={editing === "prices" ? null : <Link href="/admin/settings?edit=prices#plans" style={plainSmall}>Edit prices</Link>} />
        {editing === "prices" ? (
          <ActionForm action={onPrices}>
            <Table head={["Plan", "Price in rupees", "On"]}>
              {KINDS.map((k) => (
                <tr key={k}>
                  <td>{KIND_LABEL[k]}</td>
                  <td><input name={`price_${k}`} inputMode="decimal" defaultValue={price(k) ? price(k)!.pricePaise / 100 : ""} aria-label={`${KIND_LABEL[k]} price`} style={{ ...smallInput, width: 130 }} /> {PER[k]}</td>
                  <td><input type="checkbox" role="switch" className="sw" name={`active_${k}`} defaultChecked={price(k)?.active} aria-label={`${KIND_LABEL[k]} plan is on`} /></td>
                </tr>
              ))}
              <tr>
                <td>Free trial</td>
                <td><input name="trialDays" type="number" min={1} max={60} required defaultValue={data.trialDays} aria-label="Trial days" style={{ ...smallInput, width: 130 }} /> days</td>
                <td />
              </tr>
            </Table>
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <button type="submit" style={button.primary}>Save prices</button>
              <Link href="/admin/settings#plans" className="plain" style={button.plain}>Cancel</Link>
            </div>
          </ActionForm>
        ) : (
          <Table head={["Plan", "Meals a week", "Price", "Status"]}>
            {KINDS.map((k) => {
              const p = price(k);
              return (
                <tr key={k}>
                  <td>{KIND_LABEL[k]}</td>
                  <td>—</td>
                  <td>{p ? `${formatRupees(p.pricePaise)} ${PER[k]}` : "Not set"}</td>
                  <td><Tag tone={p?.active ? "green" : "grey"}>{p?.active ? "On" : "Off"}</Tag></td>
                </tr>
              );
            })}
            <tr><td>Free trial</td><td>{data.trialDays} days</td><td>0</td><td><Tag tone="green">On</Tag></td></tr>
          </Table>
        )}
        <div style={note}>A change does not alter a payment already made. No payment gateway is connected, so no money moves.</div>
      </section>
    </>
  );
}

const CHANNELS = ["WhatsApp", "App", "SMS", "Email"];
/** Only the app list is connected. A tick means a message is really written to that list today. */
const EVENTS: [string, string, boolean][] = [
  ["Weekly plan ready", "Customer", false], ["Meal reminder", "Customer", false], ["Cook assigned or changed", "Customer and cook", true],
  ["Cook running late", "Customer", false], ["Item unavailable, swap suggested", "Customer", true], ["New job request", "Cook", true],
  ["Meal served, please confirm", "Customer", true], ["Allergy report or no show", "Admin team (on the admin screens only)", false],
];

function Notifications({ late }: { late: number }) {
  return (
    <>
      <section style={card}>
        <CardHead title="Who gets what" />
        <Table head={["Event", ...CHANNELS]}>
          {EVENTS.map(([event, who, inApp]) => (
            <tr key={event}>
              <td><b>{event}</b><div style={{ fontSize: 12, color: C.muted }}>{who}</div></td>
              {CHANNELS.map((c) => <td key={c} aria-label={`${c}: ${c === "App" && inApp ? "sent" : "not sent"}`} style={{ color: c === "App" && inApp ? C.green : C.muted }}>{c === "App" && inApp ? "✓" : "–"}</td>)}
            </tr>
          ))}
        </Table>
        <div style={note}>WhatsApp, SMS and email are not connected.</div>
      </section>
      <section style={card}>
        <CardHead title="WhatsApp messages" action={<Later style={{ ...button.primary, ...small }}>Add a message</Later>} />
        <div style={{ color: C.muted, fontSize: 14 }}>Not available until WhatsApp is connected.</div>
      </section>
      <section style={card}>
        <CardHead title="Timing and escalation" />
        <Line label="Quiet hours (no messages)">Not available yet</Line>
        <Line label="Late alert to the admin team after"><Link href="/admin/settings#rules" style={{ color: C.ink, textDecoration: "underline" }}>{late} min</Link></Line>
        <Line label="Call the cook if a meal has not started by">Not available yet</Line>
        <Line label="Reminder to cooks to log a meal after">Not available yet</Line>
      </section>
    </>
  );
}

const LANGUAGES: [string, string, boolean][] = [["English", "Default", true], ["Hindi", "हिंदी", false], ["Marathi", "मराठी", false], ["Gujarati", "ગુજરાતી", false]];

function Languages() {
  return (
    <>
      <section style={card}>
        <CardHead title="Languages" action={<Later style={{ ...button.primary, ...small }}>Add a language</Later>} />
        <Table head={["Language", "Customer app", "Cook app", "WhatsApp and voice notes", "Translated"]}>
          {LANGUAGES.map(([name, own, live]) => (
            <tr key={name}>
              <td>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                  <Avatar name={name} />
                  <span><b>{name}</b><div style={{ fontSize: 12, color: C.muted }}>{own}</div></span>
                </span>
              </td>
              <td><Shown on={live} label={`${name} in the customer app`} /></td>
              <td><Shown on={live} label={`${name} in the cook app`} /></td>
              <td><Shown on={false} label={`${name} on WhatsApp and voice notes`} /></td>
              <td>{live ? "100%" : "—"}</td>
            </tr>
          ))}
        </Table>
        <div style={note}>The apps are in English only. There is no translation system yet.</div>
      </section>
      <section style={card}>
        <CardHead title="Defaults" />
        <Line label="Default language for new customers">English</Line>
        <Line label="Default language for new cooks">English</Line>
        <Line label="AI assistant and plans answer in">English</Line>
        <Line label="Voice notes understood">Not available yet</Line>
      </section>
      <section style={card}>
        <CardHead title="Missing translations" action={<Later style={plainSmall}>Export for translators</Later>} />
        <div style={{ color: C.muted, fontSize: 14 }}>Not available yet.</div>
      </section>
    </>
  );
}

const DOCUMENTS: [string, string, boolean][] = [
  ["Terms of service", "Customers", false], ["Privacy policy", "Customers and cooks", false], ["Not medical advice note", "Customers", false],
  ["Health data consent", "Customers", true], ["Cook agreement", "Cooks", false],
];
const asked = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

function Terms({ data, consentVersion }: { data: SettingsData; consentVersion: string }) {
  const { accepted, people } = data.consent;
  return (
    <>
      <section style={card}>
        <CardHead title="Documents" action={<Later style={{ ...button.primary, ...small }}>Publish a new version</Later>} />
        <Table head={["Document", "Version", "Applies to", "Accepted", ""]}>
          {DOCUMENTS.map(([name, who, exists]) => (
            <tr key={name}>
              <td>{name}</td>
              <td>{exists ? consentVersion : "Not written yet"}</td>
              <td>{who}</td>
              <td>{exists && people ? `${Math.round((accepted * 100) / people)}%` : "—"}</td>
              <td><Later style={plainSmall}>Edit</Later></td>
            </tr>
          ))}
        </Table>
        <div style={note}>The consent wording is a placeholder until you give the legal texts. {accepted} of {people} people have given consent.</div>
      </section>
      <section style={card}>
        <CardHead title="Data rules" />
        <Line label="Keep health data after a customer leaves">Not decided yet</Line>
        <Line label="Keep the access log for">Not decided yet</Line>
        <Line label="Logs and notes from cooks kept for">Not decided yet</Line>
        <Line label="Customer can export or erase their data">Can ask, in the app</Line>
      </section>
      <section style={card}>
        <CardHead title="Data requests" action={<Tag tone={data.requests.length ? "amber" : "grey"}>{data.requests.length} open</Tag>} />
        <Table head={["Home", "Request", "Asked", "Status", ""]}>
          {data.requests.map((r) => (
            <tr key={`${r.code}-${r.kind}`}>
              <td>#{r.code} {r.home}</td>
              <td>{r.kind === "export" ? "Export my data" : "Erase all data"}</td>
              <td>{asked(r.askedAt)}</td>
              <td><Tag tone="amber">Open</Tag></td>
              <td><Later style={plainSmall}>{r.kind === "export" ? "Send file" : "Review"}</Later></td>
            </tr>
          ))}
          {data.requests.length === 0 ? <tr><td colSpan={5} style={{ color: C.muted }}>No open request.</td></tr> : null}
        </Table>
        <div style={note}>Sending a file and erasing are not available until the data policy is given.</div>
      </section>
    </>
  );
}
