"use client";

import Link from "next/link";
import { useState } from "react";
import { MEAL_ORDER, VISIT_WINDOWS } from "@/lib/admin/screens/data";
import { capital, dayMonth, visitTime } from "@/lib/admin/screens/format";
import type { MealSlot } from "@/lib/admin/types";
import { ActionForm, type Action } from "./action-form";
import { button, C, fieldLabel, input } from "./ui";

export interface DialogHome {
  id: string;
  label: string;
  meals: MealSlot[];
  from: string;
}
export interface DialogCook {
  id: string;
  name: string;
  /** When the cook is already booked, also by a paused home. */
  busy: { start: string; end: string; until: string | null }[];
}

export function AssignDialog({ homes, cooks, today, initial, closeHref, assign }: {
  homes: DialogHome[];
  cooks: DialogCook[];
  today: string;
  initial: { homeId?: string; meal?: MealSlot; from?: string };
  closeHref: string;
  assign: Action;
}) {
  const first = homes.find((h) => h.id === initial.homeId) ?? homes[0];
  const [homeId, setHomeId] = useState(first?.id ?? "");
  const [meals, setMeals] = useState<MealSlot[]>(initial.meal ? [initial.meal] : (first?.meals ?? []));
  const [from, setFrom] = useState(initial.from && initial.from >= today ? initial.from : (first?.from ?? today));
  const [cookId, setCookId] = useState("");
  const cook = cooks.find((c) => c.id === cookId);
  const windows = MEAL_ORDER.filter((m) => meals.includes(m)).map((m) => VISIT_WINDOWS[m]);
  const busy = cook ? windows.filter((w) => cook.busy.some((b) => (b.until === null || b.until >= from) && b.start < w.end && w.start < b.end)) : [];
  const times = (list: { start: string }[]) => list.map((w) => visitTime(w.start)).join(" and ");

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(14,16,32,.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, zIndex: 10 }}>
      <div role="dialog" aria-modal="true" aria-label="Assign a cook" style={{ width: 520, maxWidth: "100%", maxHeight: "100%", overflow: "auto", background: "#fff", borderRadius: 24, padding: 24, boxShadow: "0 20px 60px rgba(0,0,0,.3)" }}>
        <h2 style={{ margin: "0 0 4px", fontSize: 22, fontWeight: 800 }}>Assign a cook</h2>
        <div style={{ fontSize: 13, color: C.muted, marginBottom: 14 }}>Choose the home, the meals and the dates.</div>
        <ActionForm action={assign}>
          <label style={fieldLabel} htmlFor="dlg-home">Home</label>
          <select id="dlg-home" name="householdId" value={homeId} style={input} onChange={(e) => {
            const next = homes.find((h) => h.id === e.target.value);
            setHomeId(e.target.value);
            setMeals(next?.meals ?? []);
            setFrom(next?.from ?? today);
          }}>
            {homes.map((h) => <option key={h.id} value={h.id}>{h.label}</option>)}
          </select>
          <div style={{ fontSize: 14, fontWeight: 800, margin: "16px 0 8px" }}>Meals</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {MEAL_ORDER.map((m) => (
              <label key={m} className="chip">
                <input type="checkbox" name="meals" value={m} checked={meals.includes(m)} onChange={(e) => setMeals(e.target.checked ? [...meals, m] : meals.filter((x) => x !== m))} />
                {capital(m)}
              </label>
            ))}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginTop: 12 }}>
            <label style={{ flex: "1 1 200px", minWidth: 0 }}><span style={fieldLabel}>From</span><input type="date" name="from" min={today} value={from} onChange={(e) => setFrom(e.target.value)} required style={input} /></label>
            <label style={{ flex: "1 1 200px", minWidth: 0 }}><span style={fieldLabel}>Until (empty for no end date)</span><input type="date" name="until" min={from} style={input} /></label>
          </div>
          <label style={{ display: "block", marginTop: 12 }}>
            <span style={fieldLabel}>Cook</span>
            <select name="cookId" required value={cookId} onChange={(e) => setCookId(e.target.value)} style={input}>
              <option value="">Choose a cook</option>
              {cooks.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          {cook && windows.length ? (
            <div style={{ background: busy.length ? "#FFF1D6" : "#EAF4D9", borderRadius: 14, padding: "10px 14px", fontSize: 13, marginTop: 12 }}>
              {busy.length ? `${cook.name} already has a home at ${times(busy)}, or keeps the time for a paused home.` : `${cook.name} is free at ${times(windows)} from ${dayMonth(from || today)}. ${cook.name} gets a request to accept, and the home is told once they do.`}
            </div>
          ) : null}
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 18 }}>
            <Link href={closeHref} className="plain" style={button.plain}>Cancel</Link>
            <button type="submit" style={button.primary}>Save assignment</button>
          </div>
        </ActionForm>
      </div>
    </div>
  );
}
