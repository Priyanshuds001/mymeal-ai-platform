import { withCookTold } from "@core/plan-review/told";
import { hasCook } from "../../truth";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { planWords } from "@core/plan-review/error-words";
import { calculateTargets } from "@core/domain/targets";
import { dayTotals, personTab } from "@core/plan-review/views";
import { planName } from "@core/account/my-plan";
import { safetyShown } from "@core/plan-review/plan";
import { customerSafetyWords } from "@core/domain/medicines";
import { indiaToday, mealDate } from "@core/plan-review/cutoff";
import { Button, Loading, Notice, Screen } from "../../components";
import { Icon } from "../../icons";
import { MealRow } from "../../meal-row";
import { dayLabel, loadPlan, NO_PLAN, useRunner } from "../../plan-data";
import { useLoad } from "../../useLoad";
import { supabase } from "../../supabase";
import { colors, ui } from "../../theme";
import { Text } from "../../ui";
import { fresh } from "../../fresh";

const WEEKDAY = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "short" });
const WEEKDAY_LONG = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "long" });
const spoken = (date: string) => dayLabel(date);
const SHORT = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "long" });
/** "21 to 27 December" (the design's line under the plan name). */
const rangeOf = (dates: string[]) => {
  if (dates.length === 0) return "";
  const a = new Date(`${dates[0]}T00:00:00Z`), b = new Date(`${dates[dates.length - 1]}T00:00:00Z`);
  return a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()} to ${SHORT.format(b)}` : `${SHORT.format(a)} to ${SHORT.format(b)}`;
};

const FAST_FOOD: Record<string, string> = { upvas_food: "upvas food only", fruits_milk: "fruits and milk only" };
const FAST_DATE = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });

const fastButton = { flex: 1, minHeight: 40, borderRadius: 20, alignItems: "center" as const, justifyContent: "center" as const, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.borderStrong };

/** A round-cornered button with a small icon in front, as the design draws "Skip or pause" and "Fasting day". */
function IconButton({ label, icon, onPress, disabled }: { label: string; icon: "pause" | "moon"; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={{ opacity: disabled ? 0.4 : 1, flex: 1, minHeight: 48, borderRadius: 24, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.borderStrong }}>
      <Icon name={icon} size={16} />
      <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>{label}</Text>
    </Pressable>
  );
}

/** The design's "Weekly plan review": a row of day chips (the picked day solid green), that day's meals, then Confirm week. */
function Plan() {
  // `?plan=<id>` opens one named plan (for example the running week); with none it is the newest plan, the one waiting for review.
  const { plan: planParam } = useLocalSearchParams<{ plan?: string }>();
  const { data, error, loading, reload } = useLoad(() => loadPlan("latest", planParam || undefined), `plan:${planParam ?? ""}`);
  const { message, busy, run } = useRunner(reload);
  const router = useRouter();
  const [picked, setPicked] = useState<number | null>(null);
  const [tab, setTab] = useState<string | null>(null);

  const confirm = () =>
    run(async () => {
      if (!data?.ctx.planId) return { kind: "error", text: NO_PLAN };
      const r = await data.ctx.actions.confirm(data.ctx.planId);
      if (!r.ok) return { kind: "error", text: r.reasons?.length ? `Not yet: ${r.reasons.join("; ")}.` : planWords(r.error) };
      router.replace("/");
      return { kind: "notice", text: "Your week is confirmed." };
    });

  const skip = (key: string) =>
    run(async () => {
      if (!data?.ctx.planId) return { kind: "error", text: NO_PLAN };
      const r = await data.ctx.actions.skip(data.ctx.planId, key);
      if (!r.ok) return { kind: "error", text: planWords(r.error) };
      return { kind: "notice", text: withCookTold("Meal skipped.", await hasCook(data.ctx.householdId)) };
    });

  const undoSkip = (key: string) =>
    run(async () => {
      if (!data?.ctx.planId) return { kind: "error", text: NO_PLAN };
      const r = await data.ctx.actions.unskip(data.ctx.planId, key);
      if (!r.ok) return { kind: "error", text: planWords(r.error) };
      return { kind: "notice", text: withCookTold("Your meal is back on.", await hasCook(data.ctx.householdId)) };
    });

  // removing a weekly fast also removes the rule, so the first press only asks
  const [removing, setRemoving] = useState<number | null>(null);
  const removeFasts = (n: number, members: string[]) =>
    run(async () => {
      setRemoving(null);
      if (!data?.ctx.planId) return { kind: "error", text: NO_PLAN };
      for (const member of members) {
        const r = await supabase.rpc("remove_fast_day", { p_plan: data.ctx.planId, p_member: member, p_day: n });
        if (r.error) return { kind: "error", text: r.error.code === "23514" ? "It is past the cut-off for that day, so the fast stays." : "We could not remove that fasting day. Please try again." };
      }
      return { kind: "notice", text: "Fasting day removed and your cook told. A weekly fast is now removed for every week. The dishes were not replanned: use Swap for different food." };
    });

  const view = data?.view ?? null;
  // the week opens on today; a week that does not hold today opens on its first day
  const today = indiaToday(new Date());
  const shownIndex = picked ?? Math.max(0, view?.days.findIndex((d) => d.date === today) ?? 0);
  const day = view?.days[Math.min(shownIndex, (view?.days.length ?? 1) - 1)];
  const past = !!day && day.date < today;
  // The design's person tabs: each person sees their own portions and figures; "Together" shows every dish once.
  const plan = data?.ctx.loaded?.plan;
  const people = plan?.people ?? [];
  const who = tab ?? (people.length === 1 ? people[0].id : "together");
  const person = people.find((p) => p.id === who);
  const entries = plan && person ? personTab(plan, person.id) : [];
  const totals = plan && person && day ? dayTotals(plan, person.id, day.day, calculateTargets(person)) : null;
  const figures = (slot: string) => {
    const e = day ? entries.find((x) => x.day === day.day && x.slot === slot) : undefined;
    return e ? `${Math.round(e.kcal)} kcal · ${Math.round(e.proteinG)} g protein` : undefined;
  };
  // who fasts on a day, as far as the open tab is concerned (boards 14 and 18)
  const fastsOn = (n: number) => (plan?.fasting ?? []).filter((f) => f.day === n && (who === "together" || f.memberId === who));
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? "Someone";
  const fasts = day ? fastsOn(day.day) : [];
  const safe = !!plan && safetyShown(plan, data!.ctx.loaded!.hasConsent);
  const words = customerSafetyWords(people);
  const pill = (on: boolean) => ({ height: 40, paddingHorizontal: 18, borderRadius: 20, justifyContent: "center" as const, backgroundColor: on ? colors.ink : colors.card, borderWidth: 1.5, borderColor: on ? colors.ink : colors.borderStrong });
  return (
    <Screen title={people.length ? planName(people.map((p) => p.goal)) : "Weekly plan"} header="bar" back={{ href: "/today", label: "Today's meals" }}
      titleSub={view ? `${rangeOf(view.days.map((d) => d.date))} · ${view.confirmed ? "confirmed" : view.status === "Ready to confirm" ? "draft" : view.status.toLowerCase()}` : undefined}
      footer={view && !view.confirmed ? (
        <>
          <Button label="Confirm week →" disabled={busy || !view.confirm.enabled} onPress={() => void confirm()} />
          <Text style={[ui.body, { textAlign: "center", marginTop: 6 }]}>{!view.confirm.enabled ? `Not ready: ${view.confirm.reasons.join("; ")}.` : "Our team assigns your cook. A cook only sees the plan after you confirm it."}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={view.outdated ? "Make a new plan" : "Change start date"} onPress={() => router.push("/start-date")} style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: 13, fontWeight: "800", color: colors.limeDark }}>{view.outdated ? "Make a new plan" : "Change start date"}</Text>
          </Pressable>
        </>
      ) : view?.days.length ? (
        // nothing makes the next week by itself, so a confirmed week always leads to it
        <Button label="Make next week" secondary onPress={() => router.push({ pathname: "/start-date", params: { from: mealDate(view.days[view.days.length - 1].date, 1) } })} />
      ) : undefined}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {message ? <Notice kind={message.kind} text={message.text} /> : null}
      {data && !view ? (
        <>
          <Text style={ui.body}>Your meal plan is not ready. Once your household details are complete and your plan is made, it will show here.</Text>
          <Button label="Make my plan" onPress={() => router.push("/start-date")} />
        </>
      ) : null}
      {view?.standard ? <Text style={[ui.body, { marginTop: 8 }]}>Standard plan, not made by the AI dietitian.</Text> : null}
      {view && people.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
          {people.map((p) => (
            <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`Show ${p.name}'s meals`} accessibilityState={{ selected: who === p.id }} onPress={() => setTab(p.id)} style={pill(who === p.id)}>
              <Text style={{ fontSize: 13, fontWeight: "700", color: who === p.id ? "#fff" : colors.text }}>{p.name}</Text>
            </Pressable>
          ))}
          {people.length > 1 ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Show every meal together" accessibilityState={{ selected: who === "together" }} onPress={() => setTab("together")} style={pill(who === "together")}>
              <Text style={{ fontSize: 13, fontWeight: "700", color: who === "together" ? "#fff" : colors.text }}>Together</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {view ? (
        <View style={{ flexDirection: "row", gap: 6, marginTop: 14 }}>
          {view.days.map((d, i) => {
            const on = i === shownIndex;
            return (
              <Pressable key={d.day} accessibilityRole="button" accessibilityLabel={fastsOn(d.day).length ? `${spoken(d.date)}, fasting day` : spoken(d.date)} accessibilityState={{ selected: on }} onPress={() => setPicked(i)}
                style={{ flex: 1, height: 58, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: on ? colors.limeDark : colors.card, borderWidth: 1, borderColor: on ? colors.limeDark : colors.border }}>
                <Text style={{ fontSize: 11, fontWeight: "600", color: on ? "#fff" : colors.muted }}>{WEEKDAY.format(new Date(`${d.date}T00:00:00Z`))}</Text>
                <Text style={{ fontSize: 17, fontWeight: "800", color: on ? "#fff" : colors.text }}>{Number(d.date.slice(8))}</Text>
                {fastsOn(d.day).length ? (
                  <Text style={{ fontSize: 9, fontWeight: "800", color: "#A35E00", backgroundColor: "#FFF1D6", borderRadius: 6, paddingHorizontal: 4, overflow: "hidden" }}>{fastsOn(d.day).some((f) => f.type === "upvas_food") ? "Upvas" : "Fast"}</Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {day && fasts.length ? (
        <View style={{ backgroundColor: "#FFF1D6", borderRadius: 16, padding: 12, marginTop: 14, gap: 10 }}>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Icon name="moon" size={16} color="#A35E00" />
            <View style={{ flex: 1 }}>
              {fasts.map((f) => (
                <Text key={f.memberId} style={{ fontSize: 12, color: colors.text }}>
                  <Text style={{ fontSize: 12, fontWeight: "800", color: colors.text }}>{`Fasting day for ${nameOf(f.memberId)} · ${FAST_DATE.format(new Date(`${day.date}T00:00:00Z`))}. `}</Text>
                  {`They eat ${FAST_FOOD[f.type] ?? "fasting food"}.`}
                </Text>
              ))}
            </View>
          </View>
          <View style={{ flexDirection: "row", gap: 8, display: past ? "none" : "flex" }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Edit fasting days" onPress={() => router.push("/fasting")} style={fastButton}>
              <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>Edit</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={busy} style={fastButton}
              onPress={() => (removing === day.day ? void removeFasts(day.day, fasts.map((f) => f.memberId)) : setRemoving(day.day))}>
              <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>{removing === day.day ? "Tap again to remove" : "Remove fasting day"}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {day && !totals ? <Text accessibilityRole="header" style={{ fontSize: 15, fontWeight: "800", color: colors.text, marginTop: 16 }}>{spoken(day.date)}</Text> : null}
      {day && totals ? (
        <View style={{ backgroundColor: colors.ink, borderRadius: 20, padding: 16, marginTop: 14 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text accessibilityRole="header" style={{ fontSize: 13, fontWeight: "800", color: "#fff" }}>{`${WEEKDAY_LONG.format(new Date(`${day.date}T00:00:00Z`))} · ${Math.round(totals.plannedKcal).toLocaleString("en-IN")} / ${Math.round(totals.targetKcal).toLocaleString("en-IN")} kcal`}</Text>
            {totals.targetMet ? <Text style={{ fontSize: 12, fontWeight: "600", color: "#C9CCDB" }}>Target met</Text> : null}
            {totals.proteinShort ? <Text style={{ fontSize: 12, fontWeight: "600", color: "#F5A623" }}>Protein below target</Text> : null}
          </View>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: "#2A2D45", marginTop: 10 }}>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.lime, width: `${Math.min(100, Math.round((totals.plannedKcal / Math.max(1, totals.targetKcal)) * 100))}%` }} />
          </View>
          <View style={{ flexDirection: "row", gap: 14, marginTop: 10 }}>
            {[["#7CC22A", "Carbs", totals.plannedCarbsG], ["#E8A317", "Fat", totals.plannedFatG], ["#E5484D", "Protein", totals.plannedProteinG]].map(([c, label, g]) => (
              <View key={String(label)} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: String(c) }} />
                <Text style={{ fontSize: 11, color: "#C9CCDB" }}>{`${label} ${Math.round(Number(g))} g`}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
      {view && safe ? (
        <View style={{ backgroundColor: colors.limeTint, borderRadius: 16, padding: 12, marginTop: 12, flexDirection: "row", gap: 10, alignItems: "center" }}>
          <Icon name="check" size={18} color={colors.limeDark} />
          <Text style={{ flex: 1, fontSize: 12, color: colors.text }}>
            <Text style={{ fontWeight: "800" }}>Safety checks passed. </Text>
            {words.checked}
          </Text>
        </View>
      ) : null}
      {view && words.advice ? <Text style={{ fontSize: 12, color: colors.muted, marginTop: 8 }}>{words.advice}</Text> : null}
      {day?.meals.map((m) => (
        <MealRow key={m.key} m={m} busy={busy} figures={totals ? figures(m.slot) : undefined}
          fastNote={fasts.filter((f) => m.eaters.some((e) => e.personId === f.memberId)).map((f) => `${nameOf(f.memberId)} fasts today: ${FAST_FOOD[f.type] ?? "fasting food"}`).join(" · ") || undefined} onSkip={(k) => void skip(k)} onUndoSkip={(k) => void undoSkip(k)} onChange={(k) => router.push({ pathname: "/meal/[key]", params: { key: k, plan: data?.ctx.planId ?? "" } })} />
      ))}
      {view && past ? <Text style={{ fontSize: 12, color: colors.muted, marginTop: 10 }}>This day has passed, so it can no longer be skipped or changed.</Text> : null}
      {view ? (
        <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
          <IconButton label="Skip or pause" icon="pause" disabled={past} onPress={() => router.push({ pathname: "/skip", params: { plan: data?.ctx.planId ?? "" } })} />
          <IconButton label="Fasting day" icon="moon" disabled={past} onPress={() => router.push("/fasting")} />
        </View>
      ) : null}
    </Screen>
  );
}

export default fresh(Plan);
