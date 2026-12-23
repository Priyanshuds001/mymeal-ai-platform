"use client";

import { useState } from "react";
import type { ChoiceMeal, Dish } from "@/app/admin/(screens)/dish-actions";
import { button, C, card, CardHead, input, note } from "./ui";

type Act = {
  find: (householdId: string, mealId: string) => Promise<{ options?: Dish[]; error?: string }>;
  send: (mealId: string, offerIds: string[]) => Promise<{ error?: string }>;
};

const DAY = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const when = (m: ChoiceMeal) => `${DAY.format(new Date(`${m.day}T00:00:00Z`))} · ${m.slot[0].toUpperCase()}${m.slot.slice(1)}`;

/** Spec 023: staff pick a coming meal and offer the family one or two other dishes beside the one planned. Nothing is typed. */
export function DishChoices({ householdId, meals, act }: { householdId: string; meals: ChoiceMeal[]; act: Act }) {
  const [mealId, setMealId] = useState("");
  const [options, setOptions] = useState<Dish[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);
  const meal = meals.find((m) => m.mealId === mealId);
  const reset = () => { setOptions(null); setPicked([]); setMessage(null); };

  const find = async () => {
    setBusy(true);
    reset();
    const out = await act.find(householdId, mealId);
    setBusy(false);
    if (out.error) return setMessage({ bad: true, text: out.error });
    if (!out.options?.length) return setMessage({ bad: false, text: "No other dish is safe for everyone at this meal." });
    setOptions(out.options);
  };
  const send = async () => {
    setBusy(true);
    setMessage(null);
    const out = await act.send(mealId, picked);
    setBusy(false);
    if (out.error) return setMessage({ bad: true, text: out.error });
    reset();
    setMessage({ bad: false, text: "Sent. The family sees these on their page." });
  };

  return (
    <div style={card}>
      <CardHead title="Send dish choices" />
      {meals.length === 0 ? <div style={{ color: C.muted, fontSize: 14 }}>No coming meal can be changed. Meals close at 6 pm the day before.</div> : (
        <>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <select aria-label="Which meal" value={mealId} onChange={(e) => { setMealId(e.target.value); reset(); }} style={{ ...input, flex: "1 1 260px" }}>
              <option value="">Choose a meal</option>
              {meals.map((m) => <option key={m.mealId} value={m.mealId}>{`${when(m)} · ${m.dish}${m.chosen ? " (family chose)" : m.sent ? " (sent)" : ""}`}</option>)}
            </select>
            <button type="button" disabled={!mealId || busy} onClick={() => void find()} className="plain" style={button.plain}>{busy && !options ? "Looking…" : "Find other dishes"}</button>
          </div>
          {meal?.sent ? <div style={note}>{`Sent: ${meal.sent.join(", ")}.${meal.chosen ? ` The family chose ${meal.chosen}.` : " No answer yet."}`}</div> : null}
          {options && meal ? (
            <fieldset style={{ border: "none", padding: 0, margin: "12px 0 0" }}>
              <legend style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>{`Planned: ${meal.dish}. Add one or two others`}</legend>
              {options.map((o) => (
                <label key={o.offerId} style={{ display: "flex", gap: 10, alignItems: "center", minHeight: 36, fontSize: 14 }}>
                  <input type="checkbox" checked={picked.includes(o.offerId)} disabled={!picked.includes(o.offerId) && picked.length >= 2}
                    onChange={(e) => setPicked((p) => (e.target.checked ? [...p, o.offerId] : p.filter((x) => x !== o.offerId)))} style={{ width: 18, height: 18, accentColor: "#4E8A0E" }} />
                  {o.name}
                </label>
              ))}
              <button type="button" disabled={busy || picked.length === 0} onClick={() => void send()} style={{ ...button.primary, marginTop: 8 }}>Send to family</button>
            </fieldset>
          ) : null}
        </>
      )}
      {message ? <div role={message.bad ? "alert" : "status"} style={{ color: message.bad ? "#C4281F" : C.muted, fontSize: 14, marginTop: 8 }}>{message.text}</div> : null}
    </div>
  );
}
