"use client";

import Link from "next/link";
import { useLayoutEffect, useState, type CSSProperties, type ReactNode } from "react";
import type { MemberHealth } from "@/app/admin/(screens)/customer-actions";
import { ActionForm, type Action } from "./action-form";
import { Avatar, button, C, card, CardHead, chip, darkCard, fieldLabel, input, Later, note, off, Page, small, Tag, type Tone } from "./ui";

const muted: CSSProperties = { color: C.muted, fontSize: 14 };
const inline: CSSProperties = { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" };
const fields: CSSProperties = { display: "flex", gap: 14, flexWrap: "wrap", marginTop: 4 };
const field: CSSProperties = { flex: "1 1 200px", minWidth: 0 };
const rule: CSSProperties = { padding: "12px 0", borderBottom: `1px solid ${C.rule}` };
const PICK = ".pick{position:relative;cursor:pointer}.pick input{position:absolute;opacity:0}.pick:has(input:checked){background:#0F1020!important;color:#fff!important;border-color:#0F1020!important}.pick:has(input:focus-visible){outline:2px solid #5EA318;outline-offset:2px}";

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label style={field}><span style={fieldLabel}>{label}</span>{children}</label>
);
const Pick = ({ name, value, on, children }: { name: string; value: string; on?: boolean; children: ReactNode }) => (
  <label className="pick plain" style={{ ...button.plain, ...small }}><input type="checkbox" name={name} value={value} defaultChecked={on} />{children}</label>
);
const Back = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href} className="plain" style={button.plain}>{children}</Link>;

export interface CustomerLine {
  id: string; code: string; name: string; area: string; phone: string; plan: string; people: number; cook: string;
  status: { key: string; label: string; tone: Tone }; flag: string | null;
}

/** Search happens here, in the page, so a name or a number never goes into the address. */
export function CustomersScreen({ rows, canAdd, requests }: { rows: CustomerLine[]; canAdd: boolean; requests?: ReactNode }) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState("all");
  const tabs = [["all", "All"], ["active", "Active"], ["trial", "Trial"], ["paused", "Paused"], ["attention", "Needs attention"]] as const;
  const inTab = (r: CustomerLine, key: string) => key === "all" || (key === "attention" ? !!r.flag || r.status.key === "nocook" : r.status.key === key);
  const q = query.trim().toLowerCase().replace(/^#/, "");
  const shown = rows.filter((r) => inTab(r, tab) && (!q || [r.name, r.code, r.phone, r.area].some((v) => v.toLowerCase().includes(q))));
  return (
    <Page title="Customers" sub="Every household on the platform, their plan and what needs attention."
      actions={<>{canAdd ? <Link href="/admin/customers/new" style={button.primary}>Add a home</Link> : null}<Later style={button.plain}>Export</Later></>}>
      <div style={{ ...inline, justifyContent: "space-between" }}>
        <div style={inline}>
          {tabs.map(([key, label]) => <button key={key} type="button" onClick={() => setTab(key)} aria-pressed={tab === key} style={chip(tab === key)}>{label} {rows.filter((r) => inTab(r, key)).length}</button>)}
        </div>
        <input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search name, home ID or phone" placeholder="Search name, home ID or phone" style={{ ...input, width: 280 }} />
      </div>
      <div className="scroll">
        <table className="t">
          <thead><tr><th>Customer</th><th>Plan</th><th>People</th><th>Cook</th><th>Status</th><th>Flag</th><th aria-label="Open" /></tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id}>
                <td>
                  <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                    <Avatar name={r.name} />
                    <div><b>{r.name}</b><div style={{ fontSize: 12, color: C.muted }}>#{r.code}{r.area ? ` · ${r.area}` : ""}</div></div>
                  </div>
                </td>
                <td>{r.plan}</td>
                <td>{r.people}</td>
                <td>{r.cook}</td>
                <td><Tag tone={r.status.tone}>{r.status.label}</Tag></td>
                <td>{r.flag ? <Tag tone="amber">{r.flag}</Tag> : "-"}</td>
                <td><Link href={`/admin/customers/${r.id}`} className="plain" style={{ ...button.plain, ...small }}>Open</Link></td>
              </tr>
            ))}
            {shown.length === 0 ? <tr><td colSpan={7} style={muted}>No homes match.</td></tr> : null}
          </tbody>
        </table>
      </div>
      <div style={note}>Opening a customer profile is logged. Health details stay hidden until you reveal them, and each reveal is written to the audit log.</div>
      {requests}
    </Page>
  );
}

export interface HomeView {
  id: string; code: string; name: string; flat: string; area: string; whatsapp: string; plan: string; status: string; consent: string; link: string;
  served: number; openIssues: number; rules: string[]; favourites: string[]; avoid: string[]; notes: string; menuApproval: boolean;
  members: { id: string; name: string; relation: string; holder: boolean; consent: boolean }[];
  cooks: { meals: string; cook: string; from: string }[];
  canPause: boolean; canCancel: boolean;
  /** Deleted by staff: it cannot get a cook or be deleted again (AC-ADM-38). */
  deleted?: boolean;
}

export function HomeScreen({ home, canEdit, act }: { home: HomeView; canEdit: boolean; act: { addMember: Action; service: Action } }) {
  const base = `/admin/customers/${home.id}`;
  const stat = (label: string, value: ReactNode) => <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 14 }}><span style={{ color: C.onDark }}>{label}</span><b style={{ textAlign: "right" }}>{value}</b></div>;
  return (
    <Page title={`Home: ${home.name}`} sub="The home, who lives there, their food rules and who cooks for them." actions={<Back href="/admin/customers">Back to homes</Back>}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 20 }}>
        <div style={{ ...darkCard, flex: "1 1 280px" }}>
          <div><div style={{ fontSize: 12, color: C.onDark }}>Home #{home.code}</div><div style={{ fontSize: 22, fontWeight: 800 }}>{home.name}</div></div>
          {stat("Flat", [home.flat, home.area].filter(Boolean).join(", ") || "—")}
          {stat("WhatsApp", home.whatsapp || "—")}
          {stat("Plan", home.plan)}
          {stat("Status", home.status)}
          {stat("Health data consent", home.consent)}
          {stat("Family link", home.link)}
          {stat("Meals served", home.served)}
          {stat("Open issues", home.openIssues)}
          {stat("Nutrition score", "—")}
          <div style={inline}>
            {canEdit ? <Link href={`${base}?view=edit`} className="plain" style={{ ...button.plain, ...small }}>Edit home</Link> : null}
            <Link href={`${base}?view=family`} className="plain" style={{ ...button.plain, ...small }}>Family link</Link>
          </div>
          <div style={{ fontSize: 12, color: C.onDark }}>Opening a home profile and its health details is written to the audit log.</div>
        </div>
        <div style={{ flex: "2 1 520px", minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={card}>
            <CardHead title="Food rules" action={canEdit ? <Link href={`${base}?view=edit`} className="plain" style={{ ...button.plain, ...small }}>Edit</Link> : undefined} />
            <div style={inline}>{home.rules.map((r) => <span key={r} style={chip(false)}>{r}</span>)}{home.rules.length === 0 ? <span style={muted}>None set.</span> : null}</div>
            <div style={note}>Favourite dishes: {home.favourites.join(", ") || "none"}. Avoid: {home.avoid.join(", ") || "none"}.</div>
          </div>
          <div style={card}>
            <CardHead title="Members" />
            {home.members.map((m) => (
              <div key={m.id} style={{ ...rule, ...inline, justifyContent: "space-between" }}>
                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <Avatar name={m.name} />
                  <div><b style={{ fontSize: 14 }}>{m.name}</b><div style={{ fontSize: 12, color: C.muted }}>{m.holder ? "Account holder" : m.relation || "Member"} · health details hidden</div></div>
                </div>
                <div style={inline}>
                  <Tag tone={m.consent ? "green" : "amber"}>{m.consent ? "Consent given" : "Consent needed"}</Tag>
                  {canEdit ? <Link href={`${base}?member=${m.id}`} className="plain" style={{ ...button.plain, ...small }}>Edit</Link> : null}
                </div>
              </div>
            ))}
            {canEdit ? (
              <ActionForm action={act.addMember} fields={{ householdId: home.id }} style={{ marginTop: 12 }}>
                <div style={inline}>
                  <input name="name" required maxLength={60} aria-label="New member's name" placeholder="Name" style={{ ...input, width: 220, height: 40 }} />
                  <button style={{ ...button.primary, ...small }}>Add a member</button>
                </div>
              </ActionForm>
            ) : null}
            <div style={note}>A member without consent is not planned. Only they can give it, in their app.</div>
          </div>
          <div style={card}>
            <CardHead title="Who cooks each meal" action={canEdit && !home.deleted ? <Link href={`/admin/assign?home=${home.id}`} style={{ ...button.primary, ...small }}>Assign a cook</Link> : undefined} />
            <div className="scroll">
              <table className="t">
                <thead><tr><th>Meals</th><th>Cook</th><th>From</th></tr></thead>
                <tbody>
                  {home.cooks.map((c, i) => <tr key={i}><td>{c.meals}</td><td>{c.cook}</td><td>{c.from}</td></tr>)}
                  {home.cooks.length === 0 ? <tr><td colSpan={3} style={muted}>No cook yet.</td></tr> : null}
                </tbody>
              </table>
            </div>
          </div>
          <div style={card}>
            <CardHead title="Remove this home" />
            {home.canPause || home.canCancel ? (
              <ActionForm action={act.service} fields={{ householdId: home.id }} style={{ marginBottom: 12 }}>
                <div style={inline}>
                  <input name="reason" required aria-label="Reason for the service change" placeholder="Reason" style={{ ...input, width: 240, height: 40 }} />
                  {home.canPause ? <button name="to" value="paused" className="plain" style={{ ...button.plain, ...small }}>Pause service</button> : null}
                  {home.canCancel ? <button name="to" value="cancelled" style={{ ...button.danger, ...small }}>Cancel service</button> : null}
                </div>
              </ActionForm>
            ) : null}
            {home.deleted ? <div style={muted}>This home was deleted. It comes back if the customer starts a plan again.</div> : <Link href={`${base}?view=remove`} style={{ ...button.danger, ...small }}>Delete home</Link>}
            <div style={note}>Delete stops the service. Erase removes everything about the home and is not available yet.</div>
          </div>
        </div>
      </div>
    </Page>
  );
}

const RULES = ["Vegetarian", "Vegetarian on Monday and Thursday", "No onion or garlic on fasting days", "Jain cooking", "Eggs allowed"];
const MEALS = [["breakfast", "Breakfast"], ["lunch", "Lunch"], ["snack", "Snack"], ["dinner", "Dinner"]] as const;

export function AddHomeScreen({ create }: { create: Action }) {
  const [members, setMembers] = useState([0]);
  return (
    <Page title="Add a home" sub="Name, flat, members and meals. You can fill in the health details next." actions={<Back href="/admin/customers">Cancel</Back>}>
      <style>{PICK}</style>
      <ActionForm action={create} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={card}>
          <CardHead title="New home" />
          <div style={fields}>
            <Field label="Home name"><input name="name" required maxLength={60} style={input} /></Field>
            <Field label="Flat and building"><input name="flat" maxLength={80} style={input} /></Field>
            <Field label="Area"><input name="area" maxLength={60} style={input} /></Field>
            <Field label="WhatsApp number"><input name="whatsapp" required inputMode="tel" placeholder="+91 98765 43210" style={input} /></Field>
          </div>
          <div style={note}>The home belongs to whoever signs in with this number. Plan and start date are chosen in their app.</div>
        </div>
        <div style={card}>
          <CardHead title="Members" action={<button type="button" onClick={() => setMembers((m) => [...m, (m.at(-1) ?? 0) + 1])} className="plain" style={{ ...button.plain, ...small }}>Add a member</button>} />
          {members.map((key, i) => (
            <div key={key} style={{ ...inline, marginBottom: 8 }}>
              <input name="member" required maxLength={60} aria-label={`Member ${i + 1} name`} placeholder={i === 0 ? "Account holder's name" : "Name"} style={{ ...input, width: 280 }} />
              {members.length > 1 ? <button type="button" onClick={() => setMembers((m) => m.filter((k) => k !== key))} className="plain" style={{ ...button.plain, ...small }}>Remove</button> : null}
            </div>
          ))}
          <div style={note}>Age, height, weight, diet, medical issues, allergies and fasting are filled in once each member has given consent.</div>
        </div>
        <div style={card}>
          <CardHead title="Meals and food rules" />
          <span style={fieldLabel}>Meals to cook</span>
          <div style={inline}>{MEALS.map(([v, l]) => <Pick key={v} name="meal" value={v} on={v !== "snack"}>{l}</Pick>)}</div>
          <span style={{ ...fieldLabel, marginTop: 12 }}>Food rules</span>
          <div style={inline}>{RULES.map((r) => <Pick key={r} name="rule" value={r}>{r}</Pick>)}</div>
        </div>
        <button style={{ ...button.primary, alignSelf: "flex-start" }}>Create home</button>
      </ActionForm>
    </Page>
  );
}

export function EditHomeScreen({ home, save }: { home: HomeView; save: Action }) {
  return (
    <Page title={`Edit home: ${home.name}`} sub="Details, food rules and what the AI planner should know." actions={<Back href={`/admin/customers/${home.id}`}>Cancel</Back>}>
      <style>{PICK}</style>
      <ActionForm action={save} fields={{ householdId: home.id }} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={card}>
          <CardHead title="Home details" />
          <div style={fields}>
            <Field label="Home name"><input name="name" required defaultValue={home.name} maxLength={60} style={input} /></Field>
            <Field label="Flat and building"><input name="flat" defaultValue={home.flat} maxLength={80} style={input} /></Field>
            <Field label="Area"><input name="area" defaultValue={home.area} maxLength={60} style={input} /></Field>
            <Field label="WhatsApp number"><input name="whatsapp" defaultValue={home.whatsapp} inputMode="tel" style={input} /></Field>
          </div>
        </div>
        <div style={card}>
          <CardHead title="Food rules" />
          <div style={inline}>{RULES.map((r) => <Pick key={r} name="rule" value={r} on={home.rules.includes(r)}>{r}</Pick>)}</div>
          <div style={{ ...fields, marginTop: 14 }}>
            <Field label="Other rules (separate with commas)"><input name="otherRules" defaultValue={home.rules.filter((r) => !RULES.includes(r)).join(", ")} style={input} /></Field>
            <Field label="Favourite dishes"><input name="favourites" defaultValue={home.favourites.join(", ")} style={input} /></Field>
            <Field label="Dishes to avoid"><input name="avoid" defaultValue={home.avoid.join(", ")} style={input} /></Field>
          </div>
        </div>
        <div style={card}>
          <CardHead title="For the AI planner" />
          <Field label="Notes for the planner"><textarea name="notes" defaultValue={home.notes} maxLength={500} style={{ ...input, height: 90, padding: 14 }} /></Field>
          <label style={{ ...inline, marginTop: 12, fontSize: 14, fontWeight: 600 }}><input type="checkbox" name="menuApproval" defaultChecked={home.menuApproval} />AI menus need my approval first</label>
          <div style={note}>When on, a menu goes to the cook only after you approve it.</div>
        </div>
        <button style={{ ...button.primary, alignSelf: "flex-start" }}>Save changes</button>
      </ActionForm>
    </Page>
  );
}

const CONDITIONS = [["diabetes", "Diabetes"], ["hypertension", "Blood pressure"], ["thyroid", "Thyroid"], ["cholesterol", "Cholesterol"], ["kidney", "Kidney"], ["pcos", "PCOS"]] as const;
const ALLERGENS = [["peanut", "Peanuts"], ["milk", "Milk"], ["gluten", "Gluten"], ["shellfish", "Shellfish"], ["tree_nut", "Tree nuts"], ["egg", "Egg"], ["fish", "Fish"], ["soy", "Soy"], ["sesame", "Sesame"], ["mustard", "Mustard"]] as const;
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const options = (list: readonly (readonly [string, string])[]) => [<option key="" value="">Not set</option>, ...list.map(([v, l]) => <option key={v} value={v}>{l}</option>)];

export function MemberScreen({ householdId, member, act }: {
  householdId: string;
  member: { id: string; name: string; consent: boolean; holder: boolean };
  act: { reveal: (profileId: string, reason: string) => Promise<{ health?: MemberHealth; error?: string }>; save: Action; remove: Action };
}) {
  const [reason, setReason] = useState("");
  const [health, setHealth] = useState<MemberHealth | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // AC-ADM-27: Next keeps a page you leave hidden rather than removing it, so the details are dropped as it is hidden
  useLayoutEffect(() => () => { setHealth(null); setReason(""); }, []);
  const show = async () => {
    setBusy(true);
    const out = await act.reveal(member.id, reason);
    setBusy(false);
    setError(out.error ?? "");
    setHealth(out.health ?? null);
  };
  const base = `/admin/customers/${householdId}`;
  return (
    <Page title={`Edit member: ${member.name}`} sub="Everything the AI needs to plan well for this person." actions={<Back href={base}>Cancel</Back>}>
      <style>{PICK}</style>
      {!member.consent ? (
        <div style={card}>
          <CardHead title={member.name} action={<Tag tone="amber">Consent needed</Tag>} />
          <div style={muted}>Health details can be added once this person has given consent in their app. Until then they are not planned.</div>
        </div>
      ) : health ? (
        <MemberForm member={member} health={health} reason={reason} save={act.save} />
      ) : (
        <div style={card}>
          <CardHead title="Health details are hidden" />
          <div style={muted}>Say why you need them. The reason and your name are written to the audit log.</div>
          <div style={{ ...inline, marginTop: 12 }}>
            <input value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason for seeing health details" placeholder="Reason" maxLength={200} style={{ ...input, width: 320 }} />
            <button type="button" onClick={show} disabled={busy || !reason.trim()} style={{ ...button.dark, ...(busy || !reason.trim() ? off : {}) }}>Show and edit</button>
          </div>
          {error ? <div role="alert" style={{ color: "#C4281F", fontSize: 14, marginTop: 8 }}>{error}</div> : null}
        </div>
      )}
      {!member.holder ? (
        <ActionForm action={act.remove} fields={{ profileId: member.id, householdId }}>
          <div style={inline}>
            <input name="reason" required aria-label="Reason for removing" placeholder="Reason for removing" style={{ ...input, width: 280, height: 40 }} />
            <button style={{ ...button.danger, ...small }}>Remove member</button>
          </div>
        </ActionForm>
      ) : null}
    </Page>
  );
}

export function MemberForm({ member, health: h, reason, save }: { member: { id: string }; health: MemberHealth; reason: string; save: Action }) {
  const [goal, setGoal] = useState(h.goal ?? "");
  const [dates, setDates] = useState(() => h.fasting.filter((f) => f.kind === "date" && f.date).map((f) => f.date as string));
  // AC-ONB-40: the database refuses a child without a date; a saved date can be changed here but not emptied
  const needsDate = h.birthDate !== null || (h.ageYears !== null ? h.ageYears < 18 : goal === "healthy_growth");
  const bmi = h.heightCm && h.weightKg ? Math.round((h.weightKg / (h.heightCm / 100) ** 2) * 10) / 10 : null;
  const known = <T extends string>(list: readonly (readonly [T, string])[], v: string) => list.some(([k]) => k === v);
  const typedPending = h.allergies.filter((a) => a.typed && !a.allergen.startsWith("ingredient:"));
  return (
    <ActionForm action={save} fields={{ profileId: member.id, reason }} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={card}>
        <CardHead title={h.name} action={<Tag tone="green">Editing</Tag>} />
        <div style={fields}>
          <Field label="Name"><input name="name" required defaultValue={h.name} maxLength={60} style={input} /></Field>
          <Field label="Date of birth"><input name="birthDate" type="date" required={needsDate} defaultValue={h.birthDate ?? ""} style={input} /></Field>
          <Field label="Sex"><select name="sex" defaultValue={h.sex ?? ""} style={input}>{options([["female", "Female"], ["male", "Male"], ["other", "Other"], ["undisclosed", "Rather not say"]])}</select></Field>
        </div>
        {h.birthDate === null ? <div style={note}>{h.ageYears !== null ? `Only an age (${h.ageYears}) is on record. ` : ""}Anyone under 18 needs a date of birth.</div> : null}
      </div>
      <div style={card}>
        <CardHead title="Body and goal" />
        <div style={fields}>
          <Field label="Height (cm)"><input name="heightCm" type="number" min={50} max={250} step="0.1" defaultValue={h.heightCm ?? ""} style={input} /></Field>
          <Field label="Weight (kg)"><input name="weightKg" type="number" min={2} max={300} step="0.1" defaultValue={h.weightKg ?? ""} style={input} /></Field>
          <Field label="Activity"><select name="activity" defaultValue={h.activity ?? ""} style={input}>{options([["sedentary", "Sitting most of the day"], ["light", "Lightly active"], ["moderate", "Moderately active"], ["active", "Active"], ["very_active", "Very active"]])}</select></Field>
          <Field label="Body goal"><select name="goal" value={goal} onChange={(e) => setGoal(e.target.value)} style={input}>{options([["lose", "Lose weight"], ["maintain", "Stay as is"], ["gain", "Gain weight"], ["healthy_growth", "Healthy growth"]])}</select></Field>
        </div>
        {bmi ? <div style={note}>BMI {bmi} is worked out for you.</div> : null}
      </div>
      <div style={card}>
        <CardHead title="Food and health" />
        <Field label="Diet"><select name="diet" defaultValue={h.diet ?? ""} style={input}>{options([["vegetarian", "Vegetarian"], ["vegan", "Vegan"], ["jain", "Jain"], ["eggetarian", "Vegetarian and egg"], ["non_vegetarian", "Vegetarian and non-veg"]])}</select></Field>
        <span style={{ ...fieldLabel, marginTop: 12 }}>Medical issues</span>
        <div style={inline}>
          {CONDITIONS.map(([v, l]) => <Pick key={v} name="condition" value={v} on={h.conditions.includes(v)}>{l}</Pick>)}
          {h.conditions.filter((c) => !known(CONDITIONS, c)).map((c) => <input key={c} type="hidden" name="condition" value={c} />)}
        </div>
        <input name="typedConditions" aria-label="Other medical issues" placeholder="Type another" defaultValue={h.typedConditions.join(", ")} style={{ ...input, marginTop: 8 }} />
        <span style={{ ...fieldLabel, marginTop: 12 }}>Allergies</span>
        <div style={inline}>{ALLERGENS.map(([v, l]) => <Pick key={v} name="allergy" value={v} on={h.allergies.some((a) => !a.typed && a.allergen === v)}>{l}</Pick>)}</div>
        <input name="typedAllergies" aria-label="Other allergies" placeholder="Type another" defaultValue={typedPending.map((a) => a.allergen).join(", ")} style={{ ...input, marginTop: 8 }} />
        <div style={note}>A typed allergy is held until a clinical reviewer matches it to ingredients.</div>
      </div>
      <div style={card}>
        <CardHead title="Fasting" />
        <span style={fieldLabel}>Which weekdays</span>
        <div style={inline}>{DAYS.map((d, i) => <Pick key={d} name="weekday" value={String(i)} on={h.fasting.some((f) => f.kind === "weekday" && f.weekday === i)}>{d}</Pick>)}</div>
        <div style={{ ...fields, marginTop: 12 }}>
          <Field label="What they eat"><select name="fastingType" defaultValue={h.fasting.find((f) => f.kind !== "festival")?.type ?? ""} style={input}>{options([["upvas_food", "Upvas food"], ["fruits_milk", "Fruit and milk"]])}</select></Field>
        </div>
        <span style={{ ...fieldLabel, marginTop: 12 }}>Dates</span>
        <div style={inline}>
          {dates.map((d, i) => <input key={i} type="date" name="fastDate" aria-label={`Fasting date ${i + 1}`} value={d} onChange={(e) => setDates((all) => all.map((x, j) => (j === i ? e.target.value : x)))} style={{ ...input, width: 180 }} />)}
          <button type="button" onClick={() => setDates((all) => [...all, ""])} className="plain" style={{ ...button.plain, ...small }}>Add a date</button>
        </div>
        <div style={note}>Weekdays and dates are saved only when you choose what they eat. Festival fasts set by the customer are kept.</div>
      </div>
      <button style={{ ...button.primary, alignSelf: "flex-start" }}>Save member</button>
    </ActionForm>
  );
}

export interface LinkView { active: boolean; expired: boolean; until: string; view: boolean; choose: boolean; rate: boolean; report: boolean }

export function FamilyLinkScreen({ home, link, act, children }: {
  children?: ReactNode;
  home: { id: string; name: string }; link: LinkView | null;
  act: { make: (householdId: string) => Promise<{ token?: string; error?: string }>; set: Action };
}) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  useLayoutEffect(() => () => setUrl(""), []);
  const make = async () => {
    const out = await act.make(home.id);
    setError(out.error ?? "");
    setCopied(false);
    setUrl(out.token ? `${window.location.origin}/family/${out.token}` : "");
  };
  const on = link?.active && !link.expired;
  return (
    <Page title={`Family link: ${home.name}`} sub="The page you share with each home. No sign-in needed." actions={<Back href={`/admin/customers/${home.id}`}>Back to home</Back>}>
      <div style={card}>
        <CardHead title="Family link" action={<Tag tone={on ? "green" : "grey"}>{!link ? "Not made" : on ? "Active" : link.expired ? "Expired" : "Off"}</Tag>} />
        {url ? (
          <>
            <div style={inline}>
              <input readOnly value={url} aria-label="Family link address" style={{ ...input, flex: "1 1 320px" }} />
              <button type="button" onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true), () => setError("Select the address and copy it"))} className="plain" style={{ ...button.plain, ...small }}>{copied ? "Copied" : "Copy"}</button>
              <Later style={{ ...button.primary, ...small }}>Send on WhatsApp</Later>
            </div>
            <div style={note}>Copy it now. The address is shown only once.</div>
          </>
        ) : <div style={muted}>{link ? `The address was shown when the link was made. It works until ${link.until}.` : "No link has been made for this home."}</div>}
        <div style={{ ...inline, marginTop: 12 }}>
          {url ? <a href={url} target="_blank" rel="noreferrer" style={button.dark}>Preview family page</a> : null}
          <button type="button" onClick={make} className="plain" style={button.plain}>{link ? "Make a new link" : "Make the link"}</button>
        </div>
        {error ? <div role="alert" style={{ color: "#C4281F", fontSize: 14, marginTop: 8 }}>{error}</div> : null}
        <div style={note}>A new link stops the old one working straight away. Share it only with people in the home. WhatsApp sending is not connected yet.</div>
      </div>
      {link ? (
        <ActionForm key={JSON.stringify(link)} action={act.set} fields={{ householdId: home.id, active: link.active ? "1" : "0" }}>
          <div style={card}>
            <CardHead title="What the family can do" />
            {([["view", "See their meals", "Today and this week, with the cook name", link.view], ["choose", "Choose between menu options", "When you send options", link.choose],
              ["rate", "Rate meals", "Thumbs and stars", link.rate], ["report", "Report a problem or message the kitchen", "Goes to your Complaints queue", link.report]] as const).map(([name, title, sub, checked]) => (
              <label key={name} style={{ ...rule, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                <span><b style={{ fontSize: 14 }}>{title}</b><div style={{ fontSize: 12, color: C.muted }}>{sub}</div></span>
                <input type="checkbox" name={name} defaultChecked={checked} style={{ width: 20, height: 20, accentColor: "#4E8A0E" }} />
              </label>
            ))}
            <div style={note}>The family page never shows health details, weights, medical issues or allergies.</div>
            <div style={{ ...inline, marginTop: 12 }}>
              <button style={button.primary}>Save</button>
              <button name="intent" value="renew" className="plain" style={button.plain}>Renew for 90 days</button>
              {link.active ? <button name="intent" value="off" style={button.danger}>Turn the link off</button> : <button name="intent" value="on" className="plain" style={button.plain}>Turn the link on</button>}
            </div>
          </div>
        </ActionForm>
      ) : null}
      {children}
    </Page>
  );
}

export function DeleteHomeScreen({ home, remove }: { home: { id: string; name: string }; remove: Action }) {
  return (
    <Page title={`Home: ${home.name}`} sub="Choose what to do." actions={<Back href={`/admin/customers/${home.id}`}>Cancel</Back>}>
      <div style={{ ...card, maxWidth: 560 }}>
        <CardHead title={`Remove ${home.name}?`} />
        <div style={rule}>
          <b style={{ fontSize: 15 }}>Delete home</b>
          <div style={muted}>Stops the service and the cook visits. Logs are kept.</div>
          <ActionForm action={remove} fields={{ householdId: home.id }} style={{ marginTop: 10 }}>
            <div style={inline}>
              <input name="reason" required aria-label="Reason for deleting" placeholder="Reason" style={{ ...input, width: 260, height: 40 }} />
              <button style={{ ...button.danger, ...small }}>Delete home</button>
            </div>
          </ActionForm>
        </div>
        <div style={{ paddingTop: 12 }}>
          <b style={{ fontSize: 15 }}>Erase all data</b>
          <div style={muted}>Removes the home, members, health data, meal logs, notes and the family link.</div>
          <div style={{ ...inline, marginTop: 10 }}><Later style={{ ...button.danger, ...small }}>Erase all data</Later><span style={{ fontSize: 12, color: C.muted }}>Not available yet</span></div>
        </div>
      </div>
    </Page>
  );
}
