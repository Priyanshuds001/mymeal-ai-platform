"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { familyHome, familyWords, menuViews, REPORT_CATEGORIES, reportMeals, type FamilyInfo, type FamilyMeal, type FamilyTab, type MealCard } from "@/lib/family/view";

const C = { page: "#F0F1F5", text: "#12142A", ink: "#0E1020", muted: "#5E637A", card: "#FFFFFF", border: "#E4E6EE", strong: "#CFD3E0", lime: "#437B0C", tint: "#EAF4D9", limeText: "#3F7A0A", amber: "#FFF1D6", amberText: "#A35E00", grey: "#ECEEF3" };

type Reply = { status: string; info?: FamilyInfo; meals?: FamilyMeal[] };

/** One request to the family route. Any network failure or slow answer reads as "try again", never a raw error. */
async function call(body: Record<string, unknown>): Promise<Reply> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15_000);
  try {
    const res = await fetch("/api/family", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal, cache: "no-store" });
    const j = (await res.json()) as Reply;
    return j && typeof j.status === "string" ? j : { status: "try_again" };
  } catch {
    return { status: "try_again" };
  } finally {
    clearTimeout(timer);
  }
}

const indiaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

function Logo() {
  return (
    <div aria-hidden style={{ width: 40, height: 40, borderRadius: 12, background: C.lime, display: "grid", placeItems: "center", flex: "none" }}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="#fff"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" /></svg>
    </div>
  );
}

function Header({ small, title }: { small: string; title: string }) {
  return (
    <header style={{ display: "flex", gap: 12, alignItems: "center" }}>
      <Logo />
      <div>
        <p style={{ fontSize: 13, color: C.muted, margin: 0 }}>{small}</p>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0, letterSpacing: -0.4 }}>{title}</h1>
      </div>
    </header>
  );
}

/** A plain plate, since the design's dish pictures are not ours to invent. */
function Plate({ size = 56 }: { size?: number }) {
  return (
    <div aria-hidden style={{ width: size, height: size, borderRadius: 14, background: "#EEF0F5", display: "grid", placeItems: "center", flex: "none" }}>
      <div style={{ width: size * 0.64, height: size * 0.64, borderRadius: "50%", background: "#fff", border: `1px solid ${C.border}`, display: "grid", placeItems: "center" }}>
        <div style={{ width: size * 0.36, height: size * 0.36, borderRadius: "50%", background: "#E7C86A" }} />
      </div>
    </div>
  );
}

const pillStyle = (status: string) => {
  const good = status === "Served" || status === "Chosen";
  const wait = status === "Choose";
  return { background: good ? C.tint : wait ? C.amber : C.grey, color: good ? C.limeText : wait ? C.amberText : C.muted, borderRadius: 10, padding: "3px 10px", fontSize: 11, fontWeight: 700 } as const;
};

const btn = (dark: boolean, disabled?: boolean) => ({ minHeight: 44, borderRadius: 26, border: "none", background: dark ? C.ink : C.lime, color: "#fff", fontWeight: 700, fontSize: 14, padding: "0 20px", cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.45 : 1, fontFamily: "inherit" }) as const;

function MealRow({ c, onChoose }: { c: MealCard; onChoose: () => void }) {
  return (
    <li style={{ listStyle: "none", background: C.card, border: `1px solid ${C.border}`, borderRadius: 24, padding: 12, display: "flex", gap: 12, alignItems: "center" }}>
      <Plate />
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ margin: 0, fontSize: 11, color: C.muted }}>{c.label}</p>
        <p style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>{c.title}</p>
        {c.note ? <p style={{ margin: 0, fontSize: 12, color: C.muted }}>{c.note}</p> : null}
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
        <span style={pillStyle(c.status)}>{c.status}</span>
        {c.action === "choose" ? <button type="button" onClick={onChoose} style={{ ...btn(true), minHeight: 44 }} aria-label={`${c.title}, ${c.label}`}>Choose</button> : null}
      </div>
    </li>
  );
}

export default function FamilyPage({ token }: { token: string }) {
  const [phase, setPhase] = useState<"loading" | "dead" | "error" | "ready">("loading");
  const [slow, setSlow] = useState(false);
  const [info, setInfo] = useState<FamilyInfo | null>(null);
  const [meals, setMeals] = useState<FamilyMeal[]>([]);
  const [tab, setTab] = useState<FamilyTab>("meals");
  const [range, setRange] = useState<"today" | "week">("today");
  const [menuId, setMenuId] = useState<string | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [which, setWhich] = useState<string | null>(null);
  const [detail, setDetail] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  // read in the browser when the data arrives, never while the page is prepared on the server, so it can never be a stale date
  const [today, setToday] = useState("");

  const load = useCallback(async () => {
    const i = await call({ action: "info", token });
    if (i.status === "link_not_working") return setPhase("dead");
    if (i.status !== "ok" || !i.info) return setPhase("error");
    setInfo(i.info);
    setToday(indiaToday());
    if (i.info.canView) {
      const m = await call({ action: "meals", token });
      if (m.status === "link_not_working") return setPhase("dead");
      if (m.status !== "ok") return setPhase("error");
      setMeals(m.meals ?? []);
    }
    setPhase("ready");
  }, [token]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0); // a timer callback, so the first answer is not a state change inside the effect itself
    return () => clearTimeout(t);
  }, [load]);
  useEffect(() => {
    if (phase !== "loading") return;
    const t = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(t);
  }, [phase]);

  /** One change at a time: a second tap before the first answer does nothing, so a double tap acts once. */
  async function act(body: Record<string, unknown>, done: () => void) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMsg(null);
    const r = await call({ ...body, token });
    inFlight.current = false;
    setBusy(false);
    if (r.status === "link_not_working") return setPhase("dead");
    if (r.status === "ok") return done();
    setMsg({ kind: "error", text: familyWords(r.status) });
  }

  if (phase === "dead") {
    return <Shell><p role="alert" style={{ fontSize: 16, fontWeight: 700, textAlign: "center", marginTop: 80 }}>{familyWords("link_not_working")}</p></Shell>;
  }
  if (phase === "loading") {
    return <Shell><p role="status" style={{ textAlign: "center", marginTop: 80, color: C.muted }}>{slow ? "Still loading. This is taking longer than usual." : "Loading your meals…"}</p></Shell>;
  }
  if (phase === "error" || !info) {
    return (
      <Shell>
        <p role="alert" style={{ textAlign: "center", marginTop: 80 }}>{familyWords("try_again")}</p>
        <div style={{ display: "grid", placeItems: "center", marginTop: 16 }}><button type="button" style={btn(true)} onClick={() => { setPhase("loading"); setSlow(false); void load(); }}>Try again</button></div>
      </Shell>
    );
  }

  const home = familyHome(info, meals, today);
  const menus = menuViews(info, meals, today);
  const menu = menus.find((m) => m.mealId === menuId) ?? menus.find((m) => !m.chosen) ?? menus[0];
  const whichList = reportMeals(meals, today);
  const tabs = home.tabs;
  const current: FamilyTab = tabs.includes(tab) ? tab : (tabs[0] ?? "meals");
  const canSend = !!category && detail.trim().length >= 10 && !busy;

  const nav = tabs.length > 1 ? (
    <nav aria-label="Family page" style={{ position: "sticky", bottom: 12, marginTop: 24, background: C.card, border: `1px solid ${C.border}`, borderRadius: 32, padding: 6, display: "flex", gap: 4 }}>
      {tabs.map((t) => (
        <button key={t} type="button" aria-current={current === t ? "page" : undefined} onClick={() => { setTab(t); setMsg(null); setSent(false); }}
          style={{ flex: 1, minHeight: 48, borderRadius: 26, border: "none", background: current === t ? C.ink : "transparent", color: current === t ? "#fff" : C.text, fontWeight: 700, fontSize: 14, cursor: "pointer", fontFamily: "inherit" }}>
          {t === "meals" ? "Meals" : t === "menu" ? "Menu" : "Message"}
        </button>
      ))}
    </nav>
  ) : null;

  const notice = msg ? <p role="alert" style={{ margin: "12px 0 0", padding: "10px 14px", borderRadius: 14, fontSize: 13, background: msg.kind === "ok" ? C.tint : "#FDE8E8", color: msg.kind === "ok" ? C.limeText : "#9B1C1C" }}>{msg.text}</p> : null;

  if (current === "menu") {
    return (
      <Shell>
        <Header small={menu ? menu.heading : home.dateLine} title={menu ? menu.title : "Menu"} />
        {notice}
        {!menu ? <p style={{ color: C.muted, marginTop: 16 }}>No menu choices right now. When the kitchen has options for you, they will show here.</p> : (
          <>
            {menus.length > 1 ? (
              <div role="group" aria-label="Which meal" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
                {menus.map((m) => <Chip key={m.mealId} on={m.mealId === menu.mealId} onClick={() => { setMenuId(m.mealId); setPick(null); setMsg(null); }}>{m.heading}</Chip>)}
              </div>
            ) : null}
            <p style={{ fontSize: 14, color: C.muted, margin: "14px 0" }}>The kitchen suggests these for your home. Pick one and the cook will see it.</p>
            <div role="radiogroup" aria-label={menu.title} style={{ display: "grid", gap: 12 }}>
              {menu.options.map((o) => {
                const on = (pick ?? menu.chosen) === o;
                return (
                  <button key={o} type="button" role="radio" aria-checked={on} onClick={() => setPick(o)}
                    style={{ display: "flex", alignItems: "center", gap: 12, textAlign: "left", background: on ? C.tint : C.card, border: `${on ? 2 : 1}px solid ${on ? C.lime : C.border}`, borderRadius: 24, padding: 12, minHeight: 72, cursor: "pointer", fontFamily: "inherit", color: C.text }}>
                    <Plate size={64} />
                    <span style={{ flex: 1, fontSize: 15, fontWeight: 800 }}>{o}</span>
                    <span aria-hidden style={{ width: 26, height: 26, borderRadius: "50%", border: on ? "none" : `2px solid ${C.strong}`, background: on ? C.lime : "transparent", display: "grid", placeItems: "center", flex: "none" }}>
                      {on ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><path d="M20 6L9 17l-5-5" /></svg> : null}
                    </span>
                  </button>
                );
              })}
            </div>
            <div style={{ marginTop: 24 }}>
              <button type="button" disabled={!pick || busy || pick === menu.chosen} style={{ ...btn(true, !pick || busy || pick === menu.chosen), width: "100%", minHeight: 52, fontSize: 15 }}
                onClick={() => void act({ action: "choose", mealId: menu.mealId, option: pick }, () => { setMsg({ kind: "ok", text: "Your choice has been sent. The cook will see it." }); setPick(null); void load(); })}>
                Send my choice
              </button>
            </div>
          </>
        )}
        {nav}
      </Shell>
    );
  }

  if (current === "message") {
    return (
      <Shell>
        <Header small="Report a problem or send a message" title="Tell the kitchen" />
        {sent ? (
          <>
            <p role="status" style={{ marginTop: 20, padding: 14, borderRadius: 20, background: C.tint, fontSize: 14 }}><strong>Sent.</strong> Our team will look at it and put it right.</p>
            <div style={{ marginTop: 16 }}><button type="button" style={btn(true)} onClick={() => { setSent(false); setCategory(null); setWhich(null); setDetail(""); setTab("meals"); }}>Back to meals</button></div>
          </>
        ) : (
          <>
            <h2 style={{ fontSize: 14, fontWeight: 800, margin: "18px 0 8px" }}>What happened?</h2>
            <div role="radiogroup" aria-label="What happened" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {REPORT_CATEGORIES.map((c) => <Chip key={c.id} radio on={category === c.id} onClick={() => setCategory(c.id)}>{c.label}</Chip>)}
            </div>
            {whichList.length ? (
              <>
                <h2 style={{ fontSize: 14, fontWeight: 800, margin: "18px 0 8px" }}>Which meal?</h2>
                <div role="group" aria-label="Which meal" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {whichList.map((w) => <Chip key={w} on={which === w} onClick={() => setWhich(which === w ? null : w)}>{w}</Chip>)}
                </div>
              </>
            ) : null}
            <label htmlFor="detail" style={{ position: "absolute", left: -9999 }}>What happened, in your own words</label>
            <textarea id="detail" value={detail} onChange={(e) => setDetail(e.target.value.slice(0, 1000))} placeholder="Lunch came 40 minutes late today." rows={5}
              style={{ width: "100%", marginTop: 14, borderRadius: 24, border: `1px solid ${C.border}`, padding: 14, fontSize: 14, fontFamily: "inherit", color: C.text, background: C.card, resize: "none", boxSizing: "border-box" }} />
            <button type="button" onClick={() => setMsg({ kind: "error", text: "Photos are not available yet. Please describe what happened." })}
              style={{ width: "100%", minHeight: 48, marginTop: 12, borderRadius: 24, border: `1px dashed ${C.strong}`, background: C.card, fontWeight: 700, fontSize: 14, cursor: "pointer", fontFamily: "inherit", color: C.text }}>Add a photo</button>
            <p style={{ fontSize: 12, color: C.muted, margin: "12px 0 0" }}>Your message goes to our team. You do not need to share any health details.</p>
            {notice}
            <div style={{ marginTop: 24 }}>
              <button type="button" disabled={!canSend} style={{ ...btn(true, !canSend), width: "100%", minHeight: 52, fontSize: 15 }}
                onClick={() => void act({ action: "report", category, meal: which, detail: detail.trim() }, () => setSent(true))}>Send to the kitchen</button>
            </div>
          </>
        )}
        {nav}
      </Shell>
    );
  }

  const cards = range === "today" ? home.today : null;
  return (
    <Shell>
      <Header small={home.dateLine} title={home.title} />
      {info.canView ? (
        <div role="tablist" aria-label="Show meals for" style={{ display: "flex", background: C.border, borderRadius: 24, padding: 4, height: 48, marginTop: 18 }}>
          {(["today", "week"] as const).map((r) => (
            <button key={r} type="button" role="tab" aria-selected={range === r} onClick={() => setRange(r)}
              style={{ flex: 1, borderRadius: 20, border: "none", background: range === r ? C.card : "transparent", fontWeight: range === r ? 800 : 600, color: range === r ? C.text : C.muted, fontSize: 14, cursor: "pointer", fontFamily: "inherit" }}>
              {r === "today" ? "Today" : "This week"}
            </button>
          ))}
        </div>
      ) : null}
      {notice}
      {cards ? (
        cards.length ? <ul style={{ padding: 0, margin: "14px 0 0", display: "grid", gap: 10 }}>{cards.map((c) => <MealRow key={c.mealId} c={c} onChoose={() => { setMenuId(c.mealId); setPick(null); setTab("menu"); }} />)}</ul>
          : <p style={{ color: C.muted, marginTop: 16 }}>No meals planned for today.</p>
      ) : home.week.length ? home.week.map((d) => (
        <section key={d.heading} aria-label={d.heading}>
          <h2 style={{ fontSize: 13, fontWeight: 800, color: C.muted, margin: "18px 0 8px" }}>{d.heading}</h2>
          <ul style={{ padding: 0, margin: 0, display: "grid", gap: 10 }}>{d.cards.map((c) => <MealRow key={c.mealId} c={c} onChoose={() => { setMenuId(c.mealId); setPick(null); setTab("menu"); }} />)}</ul>
        </section>
      )) : <p style={{ color: C.muted, marginTop: 16 }}>No meals planned for this week yet.</p>}
      {info.canReport ? (
        <div style={{ marginTop: 14, background: C.tint, borderRadius: 20, padding: 14 }}>
          <p style={{ margin: 0, fontSize: 14 }}><strong>Something not right?</strong> Tell the kitchen and we will fix it.</p>
          <button type="button" style={{ ...btn(false), marginTop: 10 }} onClick={() => setTab("message")}>Report a problem</button>
        </div>
      ) : null}
      {nav}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div style={{ maxWidth: 430, margin: "0 auto", padding: "24px 20px 32px", minHeight: "100vh", boxSizing: "border-box" }}>{children}</div>;
}

function Chip({ on, onClick, children, radio }: { on: boolean; onClick: () => void; children: React.ReactNode; radio?: boolean }) {
  return (
    <button type="button" role={radio ? "radio" : undefined} aria-checked={radio ? on : undefined} aria-pressed={radio ? undefined : on} onClick={onClick}
      style={{ minHeight: 44, borderRadius: 24, padding: "0 16px", fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", border: `1.5px solid ${on ? C.ink : C.strong}`, background: on ? C.ink : C.card, color: on ? "#fff" : C.text }}>
      {children}
    </button>
  );
}
