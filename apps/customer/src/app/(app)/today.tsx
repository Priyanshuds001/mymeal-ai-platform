import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { planWords } from "@core/plan-review/error-words";
import { remainingLine } from "@core/consumption/intake";
import type { PartialShare } from "@core/consumption/confirm";
import { Chip, Loading, Notice, Screen } from "../../components";
import { confirmEater, loadDay, type EaterState, type MealState } from "../../consumption-data";
import { MealRow } from "../../meal-row";
import { dayLabel, NO_PLAN, useRunner } from "../../plan-data";
import { useLoad } from "../../useLoad";
import { colors } from "../../theme";
import { Text } from "../../ui";

const SLOT: Record<string, string> = { breakfast: "Breakfast", lunch: "Lunch", snack: "Snack", dinner: "Dinner" };
const KCAL = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

function Cell({ value, label, dark }: { value: string; label: string; dark?: boolean }) {
  return (
    <View style={{ flex: 1, alignItems: "center" }}>
      <Text style={{ fontSize: 20, fontWeight: "800", color: dark ? colors.limeDark : colors.text }}>{value}</Text>
      <Text style={{ fontSize: 11, color: colors.muted }}>{label}</Text>
    </View>
  );
}

/** The design's calorie strip: Goal − Confirmed = Remaining (AC-EAT-14). Only confirmed meals count (AC-EAT-13). */
function Strip({ goal, eaten, nothing }: { goal: number; eaten: number; nothing: boolean }) {
  const left = remainingLine(goal, eaten);
  return (
    <View style={{ backgroundColor: colors.card, borderRadius: 24, borderWidth: 1, borderColor: colors.border, padding: 16, marginTop: 14 }}>
      <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, marginBottom: 10 }}>Calories remaining</Text>
      <View accessible accessibilityLabel={`Goal ${KCAL.format(goal)}, confirmed ${nothing ? 0 : KCAL.format(eaten)}, ${left.over ? left.text : `remaining ${KCAL.format(left.remaining)}`} kcal`} style={{ flexDirection: "row", alignItems: "center" }}>
        <Cell value={KCAL.format(goal)} label="Goal" />
        <Text style={{ fontSize: 18, color: colors.muted }}>−</Text>
        <Cell value={nothing ? "0" : KCAL.format(eaten)} label="Confirmed" />
        <Text style={{ fontSize: 18, color: colors.muted }}>=</Text>
        <Cell value={left.over ? "Over" : KCAL.format(left.remaining)} label={left.over ? left.text : "Remaining"} dark />
      </View>
      <Text style={{ fontSize: 11, color: colors.muted, marginTop: 10 }}>
        {nothing ? "Nothing confirmed yet. " : ""}Only meals you confirm are counted. These figures are a guide, not medical advice.
      </Text>
    </View>
  );
}

/** One person's three answers for one meal, as the design's "Ate it / Partly / Skipped" row. Partly asks how much. */
function Answers({ e, locked, busy, onPick, showName }: { e: EaterState; locked: boolean; busy: boolean; onPick: (e: EaterState, o: "full" | "partial" | "skipped", s?: PartialShare) => void; showName: boolean }) {
  const [asking, setAsking] = useState(false);
  const off = locked || busy;
  return (
    <View style={{ marginTop: 8 }}>
      {showName ? <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, marginBottom: 4 }}>{e.name}</Text> : null}
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Chip label="Ate it" on={e.outcome === "full"} disabled={off} accessibilityLabel={`${e.name}: ate it`} onPress={() => { setAsking(false); onPick(e, "full"); }} />
        <Chip label="Partly" on={e.outcome === "partial" || asking} disabled={off} accessibilityLabel={`${e.name}: partly`} onPress={() => setAsking((a) => !a)} />
        <Chip label="Skipped" on={e.outcome === "skipped"} disabled={off} accessibilityLabel={`${e.name}: skipped`} onPress={() => { setAsking(false); onPick(e, "skipped"); }} />
      </View>
      {asking && !off ? (
        <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
          <Chip label="About half" accessibilityLabel={`${e.name}: about half`} onPress={() => { setAsking(false); onPick(e, "partial", "half"); }} />
          <Chip label="Most of it" accessibilityLabel={`${e.name}: most of it`} onPress={() => { setAsking(false); onPick(e, "partial", "most"); }} />
        </View>
      ) : null}
    </View>
  );
}

/** Today's meals in the design's board: calories strip, then each meal with its confirmation (spec 009 AC-EAT-01 to 08, 13, 14). */
export default function Today() {
  const { data, error, loading, reload } = useLoad(loadDay);
  const { message, busy, run } = useRunner(reload);
  const router = useRouter();
  useFocusEffect(useCallback(() => { void reload(); }, [reload]));
  const [who, setWho] = useState<string | null>(null);

  const skip = (key: string) =>
    run(async () => {
      if (!data?.base.ctx.planId) return { kind: "error", text: NO_PLAN };
      const r = await data.base.ctx.actions.skip(data.base.ctx.planId, key);
      if (!r.ok) return { kind: "error", text: planWords(r.error) };
      return { kind: "notice", text: "Meal skipped. Your cook has been told." };
    });

  const answer = (m: MealState) => (e: EaterState, outcome: "full" | "partial" | "skipped", share?: PartialShare) =>
    run(async () => {
      if (!m.mealId) return { kind: "error", text: "Your cook has not served this meal yet" };
      const r = await confirmEater(m.mealId, e, outcome, share);
      return r.ok ? { kind: "notice", text: "Saved. Only confirmed meals are counted." } : { kind: "error", text: r.text };
    });

  const sameForAll = (m: MealState) => (outcome: "full" | "skipped") =>
    run(async () => {
      if (!m.mealId) return { kind: "error", text: "Your cook has not served this meal yet" };
      const failed: string[] = [];
      let saved = 0;
      for (const e of m.eaters) {
        if (e.outcome === outcome) continue; // already answered this way; do not add another row
        const r = await confirmEater(m.mealId, e, outcome);
        if (r.ok) saved += 1;
        else failed.push(e.name);
      }
      if (failed.length) return { kind: "error", text: `${saved ? `Saved for ${saved} ${saved === 1 ? "person" : "people"}. ` : ""}Could not save for ${failed.join(", ")}. Please try again.` };
      return { kind: "notice", text: "Saved for everyone. Only confirmed meals are counted." };
    });

  const person = data?.people.find((p) => p.personId === who) ?? data?.people[0];
  const loaded = data?.base.ctx.loaded ?? null;

  return (
    <Screen title="Today's meals" subtitle={data?.date ? dayLabel(data.date) : undefined} back={{ href: "/plan", label: "Weekly plan" }}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {message ? <Notice kind={message.kind} text={message.text} /> : null}
      {data && !loaded ? <Text style={{ fontSize: 14, color: colors.muted, marginTop: 12 }}>{NO_PLAN} Make your plan from Weekly plan.</Text> : null}
      {data && loaded && data.meals.length === 0 ? <Text style={{ fontSize: 14, color: colors.muted, marginTop: 12 }}>There are no meals planned for today.</Text> : null}

      {data && data.people.length > 1 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
          {data.people.map((p) => <Chip key={p.personId} label={p.name} on={p.personId === person?.personId} onPress={() => setWho(p.personId)} />)}
        </View>
      ) : null}
      {person ? <Strip goal={person.goalKcal} eaten={person.intake.kcal} nothing={person.intake.nothingConfirmed} /> : null}

      {data?.meals.map((m) => (
        <View key={m.card.key}>
          <MealRow m={m.card} busy={busy} figures={m.eaters.map((e) => `${e.name} ${KCAL.format(e.planned?.kcal ?? 0)} kcal`).join(" · ")} onSkip={(k) => void skip(k)} onChange={(k) => router.push({ pathname: "/meal/[key]", params: { key: k } })} />
          {!m.card.skipped ? (
            <View style={{ marginTop: -4, marginBottom: 10, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: colors.card, borderRadius: 20, borderWidth: 1, borderColor: colors.border }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ fontSize: 12, fontWeight: "700", color: m.locked ? colors.muted : colors.limeDark, flex: 1 }}>
                  {m.locked ?? (m.eaters.every((e) => e.outcome === "unconfirmed") ? "Waiting for your confirmation" : "You can change this for 48 hours")}
                </Text>
                {m.mealId && !m.locked ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={`${m.rated ? "Edit your rating of" : "Rate"} ${SLOT[m.card.slot] ?? m.card.slot}`} style={{ minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "flex-end" }}
                    onPress={() => router.push({ pathname: "/rate/[meal]", params: { meal: m.mealId! } })}>
                    <Text style={{ fontSize: 13, fontWeight: "800", color: colors.limeDark }}>{m.rated ? "Rated · edit" : "Rate"}</Text>
                  </Pressable>
                ) : null}
              </View>
              {m.eaters.length > 1 && !m.locked ? (
                <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
                  <Chip label="Everyone ate it" disabled={busy} accessibilityLabel="Same for everyone: ate it" onPress={() => void sameForAll(m)("full")} />
                  <Chip label="Everyone skipped" disabled={busy} accessibilityLabel="Same for everyone: skipped" onPress={() => void sameForAll(m)("skipped")} />
                </View>
              ) : null}
              {m.eaters.map((e) => (
                <Answers key={e.personId} e={e} locked={!!m.locked} busy={busy} showName={m.eaters.length > 1} onPick={(x, o, s) => void answer(m)(x, o, s)} />
              ))}
            </View>
          ) : null}
        </View>
      ))}
    </Screen>
  );
}
