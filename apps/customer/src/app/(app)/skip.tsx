import { withCookTold } from "@core/plan-review/told";
import { hasCook } from "../../truth";
import { useState } from "react";
import { Pressable, Switch, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { slotTime } from "@core/consumption/home";
import { planWords } from "@core/plan-review/error-words";
import { indiaToday } from "@core/plan-review/cutoff";
import { Button, Loading, Notice, Screen, card } from "../../components";
import { Icon } from "../../icons";
import { dayLabel, loadPlan, NO_PLAN, useRunner } from "../../plan-data";
import { useLoad } from "../../useLoad";
import { colors, ui } from "../../theme";
import { Text } from "../../ui";
import { fresh } from "../../fresh";

const SLOT: Record<string, string> = { breakfast: "Breakfast", lunch: "Lunch", snack: "Snack", dinner: "Dinner" };
const WEEKDAY = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "short" });

/**
 * The design's "Skip meals" board: a day strip, that day's meals each with a switch, then Save changes. Turning a
 * skipped meal's switch off puts the meal back, until its cut-off.
 */
function Skip() {
  // `?plan=<id>` skips from one named plan (the one on the Weekly plan screen); with none it is the running week.
  const { plan: planParam } = useLocalSearchParams<{ plan?: string }>();
  const { data, error, loading, reload } = useLoad(() => loadPlan("current", planParam || undefined));
  const { message, busy, run } = useRunner(reload);
  const router = useRouter();
  const [picked, setPicked] = useState<number | null>(null);
  // the meals whose switch differs from what is saved
  const [changed, setChanged] = useState<string[]>([]);

  const days = data?.view?.days ?? [];
  const today = indiaToday(new Date());
  const firstOpen = days.findIndex((d) => d.date >= today && d.meals.some((m) => m.canSkip || m.canUndoSkip));
  // the day still open for skipping, else today
  const index = picked ?? Math.max(0, firstOpen >= 0 ? firstOpen : days.findIndex((d) => d.date === today));
  const day = days[Math.min(index, Math.max(0, days.length - 1))];

  const save = () =>
    run(async () => {
      if (!data?.ctx.planId) return { kind: "error", text: NO_PLAN };
      const wasSkipped = new Set(days.flatMap((d) => d.meals).filter((m) => m.skipped).map((m) => m.key));
      let skipped = 0;
      let back = 0;
      const said = () => [skipped ? `${skipped} ${skipped === 1 ? "meal" : "meals"} skipped.` : "", back ? `${back} ${back === 1 ? "meal" : "meals"} back on.` : ""].filter(Boolean).join(" ");
      for (const key of changed) {
        const r = wasSkipped.has(key) ? await data.ctx.actions.unskip(data.ctx.planId, key) : await data.ctx.actions.skip(data.ctx.planId, key);
        if (!r.ok) {
          setChanged(changed.slice(skipped + back));
          return { kind: "error", text: `${said()} ${planWords(r.error)}`.trim() };
        }
        if (wasSkipped.has(key)) back++;
        else skipped++;
      }
      setChanged([]);
      return { kind: "notice", text: withCookTold(said(), await hasCook(data.ctx.householdId)) };
    });

  return (
    <Screen title="Skip meals" header="bar" back={{ href: "/profile", label: "Profile" }}
      footer={day ? <Button label={busy ? "Saving…" : "Save changes"} disabled={busy || changed.length === 0} onPress={() => void save()} /> : undefined}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {message ? <Notice kind={message.kind} text={message.text} /> : null}
      {data && !day ? <Text style={ui.body}>{NO_PLAN}</Text> : null}
      {day ? (
        <>
          <View style={{ flexDirection: "row", gap: 6, marginTop: 8 }}>
            {days.map((d, i) => {
              const on = d.day === day.day;
              return (
                <Pressable key={d.day} accessibilityRole="button" accessibilityLabel={dayLabel(d.date)} accessibilityState={{ selected: on, disabled: d.date < today }} disabled={d.date < today} onPress={() => setPicked(i)}
                  style={{ flex: 1, height: 58, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: on ? colors.limeDark : colors.card, borderWidth: 1, borderColor: on ? colors.limeDark : colors.border, opacity: d.date < today ? 0.35 : 1 }}>
                  <Text style={{ fontSize: 11, fontWeight: "600", color: on ? "#fff" : colors.muted }}>{WEEKDAY.format(new Date(`${d.date}T00:00:00Z`))}</Text>
                  <Text style={{ fontSize: 17, fontWeight: "800", color: on ? "#fff" : colors.text }}>{Number(d.date.slice(8))}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={[card, { marginTop: 14 }]}>
            <Text accessibilityRole="header" style={ui.caps}>{dayLabel(day.date).replace(",", "")}</Text>
            {day.meals.map((m, i) => {
              const on = m.skipped !== changed.includes(m.key);
              return (
                <View key={m.key} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: colors.limeTint, alignItems: "center", justifyContent: "center" }}>
                    <Icon name="leaf" size={20} color={colors.limeDark} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 11, fontWeight: "500", color: colors.muted }}>{`${SLOT[m.slot] ?? m.slot} · ${slotTime(m.slot)}`}</Text>
                    <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{m.name}</Text>
                    {!m.canSkip && !m.skipped && m.lockedReason ? <Text style={{ fontSize: 11, color: colors.muted }}>{m.lockedReason}</Text> : null}
                  </View>
                  <View style={{ alignItems: "center" }}>
                    <Switch accessibilityLabel={`Skip ${m.name}`} value={on} disabled={busy || !(m.canSkip || m.canUndoSkip)} trackColor={{ false: colors.borderStrong, true: colors.limeDark }} thumbColor="#fff"
                      onValueChange={(v) => setChanged((list) => (v !== m.skipped ? [...list.filter((k) => k !== m.key), m.key] : list.filter((k) => k !== m.key)))} />
                    <Text style={{ fontSize: 11, color: colors.muted }}>{m.skippedBecause === "paused" ? "Paused" : m.skipped && on ? "Skipped" : "Skip"}</Text>
                  </View>
                </View>
              );
            })}
          </View>
          <Text style={{ fontSize: 12, color: colors.muted, marginTop: 10 }}>Skipped meals are not cooked and not counted. Skipping closes at 6 pm the day before. Until then, turn the switch off to put a meal back.</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Pause service for several days" onPress={() => router.push("/pause")}
            style={{ marginTop: 14, minHeight: 48, borderRadius: 24, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.borderStrong }}>
            <Icon name="pause" size={16} />
            <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>Pause service for several days</Text>
          </Pressable>
        </>
      ) : null}
    </Screen>
  );
}

export default fresh(Skip);
