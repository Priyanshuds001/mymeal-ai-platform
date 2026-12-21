import { useState } from "react";
import { Text, View } from "react-native";
import { makePlanWords, planWords } from "@core/plan-review/error-words";
import { planContextFrom } from "@core/plan-review/context-from-client";
import { planDbFrom } from "@core/plan-review/supabase-port";
import { buildWeekView, type MealCard } from "@core/plan-review/screen-view";
import { Button, card, Loading, Notice, Screen } from "../../components";
import { makePlanOnServer } from "../../api";
import { supabase } from "../../supabase";
import { useLoad } from "../../useLoad";
import { colors, ui } from "../../theme";

const SLOT: Record<string, string> = { breakfast: "Breakfast", lunch: "Lunch", snack: "Snack", dinner: "Dinner" };
const DATE = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
const label = (date: string) => DATE.format(new Date(`${date}T00:00:00Z`));

/** The signed-in customer's plan, read as themselves: row-level security applies. Swaps need the server key, so they are not offered here yet. */
async function loadPlan() {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("signed_out");
  const ctx = await planContextFrom({ db: planDbFrom(supabase), userId: data.user.id, offerSwaps: async () => ({ ok: false, error: "save_failed" }) });
  const view = ctx.loaded ? buildWeekView(ctx.loaded.plan, { now: ctx.now(), hasConsent: ctx.loaded.hasConsent }) : null;
  return { ctx, view };
}

function Meal({ m, onSkip, busy }: { m: MealCard; onSkip: (key: string) => void; busy: boolean }) {
  return (
    <View style={card}>
      <Text style={{ fontSize: 13, fontWeight: "700", color: colors.muted, textTransform: "uppercase" }}>{SLOT[m.slot] ?? m.slot}</Text>
      <Text style={{ fontSize: 18, fontWeight: "600", color: m.skipped ? "#737373" : colors.text, textDecorationLine: m.skipped ? "line-through" : "none" }}>{m.name}</Text>
      <Text style={ui.body}>{m.eaters.map((e) => `${e.name} ${Math.round(e.portion * 10) / 10}×`).join(" · ")}</Text>
      {m.skipped ? <Text style={ui.body}>{m.skippedBecause === "paused" ? "Paused" : "Skipped"}</Text> : null}
      {m.fasting && !m.skipped ? <Text style={{ color: "#92400e", marginTop: 4 }}>Fasting</Text> : null}
      {m.changedAfterConfirm ? <Text style={ui.body}>Changed after you confirmed. Your cook has been told.</Text> : null}
      {m.lockedReason && !m.skipped ? <Text style={ui.body}>{m.lockedReason}</Text> : null}
      {m.canSkip ? <Button label={`Skip ${m.name}`} secondary disabled={busy} onPress={() => onSkip(m.key)} /> : null}
    </View>
  );
}

export default function Plan() {
  const { data, error, loading, reload } = useLoad(loadPlan);
  const [message, setMessage] = useState<{ kind: "notice" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(work: () => Promise<{ kind: "notice" | "error"; text: string }>) {
    setBusy(true);
    setMessage(null);
    try {
      setMessage(await work());
    } catch {
      setMessage({ kind: "error", text: planWords("save_failed") });
    }
    setBusy(false);
    await reload();
  }

  const makePlan = () =>
    run(async () => {
      const r = await makePlanOnServer();
      if (r.status === "saved") return { kind: "notice", text: "Your plan is ready. Please look it over and confirm." };
      if (r.status === "exists") return { kind: "notice", text: "Your plan is ready." };
      if (r.status === "rejected") return { kind: "notice", text: r.message ?? makePlanWords("save_failed") };
      if (r.status === "sign_in" || r.status === "forbidden") return { kind: "error", text: "Please sign in again." };
      return { kind: "error", text: makePlanWords(r.status) };
    });

  const confirm = () =>
    run(async () => {
      if (!data?.ctx.planId) return { kind: "error", text: "You do not have a plan yet." };
      const r = await data.ctx.actions.confirm(data.ctx.planId);
      if (!r.ok) return { kind: "error", text: r.reasons?.length ? `Not yet: ${r.reasons.join("; ")}.` : planWords(r.error) };
      return { kind: "notice", text: "Your week is confirmed." };
    });

  const skip = (key: string) =>
    run(async () => {
      if (!data?.ctx.planId) return { kind: "error", text: "You do not have a plan yet." };
      const r = await data.ctx.actions.skip(data.ctx.planId, key);
      if (!r.ok) return { kind: "error", text: planWords(r.error) };
      return { kind: "notice", text: "Meal skipped. Your cook has been told." };
    });

  const view = data?.view ?? null;
  return (
    <Screen title="Your week" subtitle={view?.status}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {message ? <Notice kind={message.kind} text={message.text} /> : null}
      {data && !view ? (
        <>
          <Text style={ui.body}>Your meal plan is not ready. Once your household details are complete and your plan is made, it will show here.</Text>
          <Button label={busy ? "Making your plan…" : "Make my plan"} disabled={busy} onPress={() => void makePlan()} />
        </>
      ) : null}
      {view && !view.confirmed ? (
        <>
          <Button label="Confirm week" disabled={busy || !view.confirm.enabled} onPress={() => void confirm()} />
          {!view.confirm.enabled ? <Text style={ui.body}>Not ready: {view.confirm.reasons.join("; ")}.</Text> : null}
        </>
      ) : null}
      {view?.days.map((d) => (
        <View key={d.day}>
          <Text accessibilityRole="header" style={{ fontSize: 18, fontWeight: "700", color: colors.text, marginTop: 24 }}>{label(d.date)}</Text>
          {d.meals.map((m) => <Meal key={m.key} m={m} onSkip={(k) => void skip(k)} busy={busy} />)}
        </View>
      ))}
    </Screen>
  );
}
