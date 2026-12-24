import { withCookTold } from "@core/plan-review/told";
import { hasCook } from "../../truth";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { planWords } from "@core/plan-review/error-words";
import { slotTime } from "@core/consumption/home";
import { remainingLine } from "@core/consumption/intake";
import type { PartialShare } from "@core/consumption/confirm";
import { Chip, Loading, Notice, Screen } from "../../components";
import { confirmEater, loadDay, type EaterState, type MealState } from "../../consumption-data";
import { Icon } from "../../icons";
import { dayLabel, NO_PLAN, useRunner } from "../../plan-data";
import { useLoad } from "../../useLoad";
import { colors } from "../../theme";
import { Text } from "../../ui";
import { fresh } from "../../fresh";

const SLOT: Record<string, string> = { breakfast: "Breakfast", lunch: "Lunch", snack: "Snack", dinner: "Dinner" };
const KCAL = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const AMBER = "#F5A623";
const SERVED = ["served", "confirmed_eaten", "partially_eaten", "skipped", "unconfirmed"];

function Cell({ value, label, color }: { value: string; label: string; color?: string }) {
  return (
    <View style={{ flex: 1, alignItems: "center" }}>
      <Text style={{ fontSize: 28, fontWeight: "800", color: color ?? "#fff", letterSpacing: -0.5 }}>{value}</Text>
      <Text style={{ fontSize: 12, color: "#B9BDD1" }}>{label}</Text>
    </View>
  );
}

/** The design's dark card: Goal − Confirmed = Remaining over a green progress bar (AC-EAT-13, 14). Only confirmed meals count. */
function Strip({ goal, eaten, nothing }: { goal: number; eaten: number; nothing: boolean }) {
  const left = remainingLine(goal, eaten);
  const done = nothing || goal <= 0 ? 0 : Math.min(1, eaten / goal);
  return (
    <View style={{ backgroundColor: colors.ink, borderRadius: 24, padding: 16, marginTop: 14 }}>
      <Text style={{ fontSize: 14, fontWeight: "800", color: "#fff", marginBottom: 12 }}>Calories Remaining</Text>
      <View accessible accessibilityLabel={`Goal ${KCAL.format(goal)}, confirmed ${nothing ? 0 : KCAL.format(eaten)}, ${left.over ? left.text : `remaining ${KCAL.format(left.remaining)}`} kcal`} style={{ flexDirection: "row", alignItems: "center" }}>
        <Cell value={KCAL.format(goal)} label="Goal" />
        <Text style={{ fontSize: 20, color: "#B9BDD1" }}>−</Text>
        <Cell value={nothing ? "0" : KCAL.format(eaten)} label="Confirmed" />
        <Text style={{ fontSize: 20, color: "#B9BDD1" }}>=</Text>
        <Cell value={left.over ? "Over" : KCAL.format(left.remaining)} label={left.over ? left.text : "Remaining"} color={AMBER} />
      </View>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: "#2A2D45", marginTop: 14, overflow: "hidden" }}>
        <View style={{ width: `${Math.round(done * 100)}%`, height: 6, borderRadius: 3, backgroundColor: colors.lime }} />
      </View>
      <Text style={{ fontSize: 11, color: "#B9BDD1", marginTop: 10 }}>{nothing ? "Nothing confirmed yet. " : ""}Only meals you confirm are counted. These figures are a guide, not medical advice.</Text>
    </View>
  );
}

/** The round pill that answers one meal. The chosen answer is green; with no answer yet, "Ate it" leads, as in the design. */
function Pill({ label, a11y, on, selected, disabled, onPress }: { label: string; a11y: string; on: boolean; selected?: boolean; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y} accessibilityState={{ selected: selected ?? on, disabled }} disabled={disabled} onPress={onPress}
      style={{ flex: 1, minHeight: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: on ? colors.limeDark : colors.card, borderWidth: 1.5, borderColor: on ? colors.limeDark : colors.borderStrong, opacity: disabled && !selected ? 0.45 : 1 }}>
      <Text style={{ fontSize: 15, fontWeight: "800", color: on ? "#fff" : colors.text }}>{label}</Text>
    </Pressable>
  );
}

/** One person's three answers for one meal. Partly asks how much. */
function Answers({ e, locked, busy, onPick, showName }: { e: EaterState; locked: boolean; busy: boolean; onPick: (e: EaterState, o: "full" | "partial" | "skipped", s?: PartialShare) => void; showName: boolean }) {
  const [asking, setAsking] = useState(false);
  const [editing, setEditing] = useState(false);
  const none = e.outcome === "unconfirmed";
  // once answered, the three buttons are closed; "Change answer" opens them again within the 48 hours
  const closed = !none && !editing;
  const off = locked || busy || closed;
  const pick = (o: "full" | "partial" | "skipped", s?: PartialShare) => { setAsking(false); setEditing(false); onPick(e, o, s); };
  return (
    <View style={{ marginTop: 10 }}>
      {showName ? <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, marginBottom: 4 }}>{e.name}</Text> : null}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Pill label="Ate it" a11y={`${e.name}: ate it`} on={e.outcome === "full" || none} selected={e.outcome === "full"} disabled={off} onPress={() => pick("full")} />
        <Pill label="Partly" a11y={`${e.name}: partly`} on={e.outcome === "partial" || asking} selected={e.outcome === "partial"} disabled={off} onPress={() => setAsking((a) => !a)} />
        <Pill label="Skipped" a11y={`${e.name}: skipped`} on={e.outcome === "skipped"} disabled={off} onPress={() => pick("skipped")} />
      </View>
      {closed && !locked ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${e.name}: change answer`} disabled={busy} onPress={() => setEditing(true)} hitSlop={8} style={{ minHeight: 36, alignSelf: "flex-end", justifyContent: "center" }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: colors.limeDark }}>Change answer</Text>
        </Pressable>
      ) : null}
      {asking && !off ? (
        <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
          <Pill label="About half" a11y={`${e.name}: about half`} on={false} disabled={false} onPress={() => pick("partial", "half")} />
          <Pill label="Most of it" a11y={`${e.name}: most of it`} on={false} disabled={false} onPress={() => pick("partial", "most")} />
        </View>
      ) : null}
    </View>
  );
}

/** The gold "Rate" pill on a served meal; grey and off until the cook has served it. */
function RatePill({ on, rated, label, onPress }: { on: boolean; rated: boolean; label: string; onPress: () => void }) {
  const look = { minHeight: 36, minWidth: 70, borderRadius: 18, paddingHorizontal: 12, flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "center" as const, gap: 5, backgroundColor: on ? "#FFC21A" : colors.track };
  const inner = (
    <>
      <Icon name="star" size={14} color={on ? colors.text : "#8F94AB"} />
      <Text style={{ fontSize: 13, fontWeight: "800", color: on ? colors.text : "#8F94AB" }}>{rated ? "Rated" : "Rate"}</Text>
    </>
  );
  // before the cook has served the meal the pill is only a label, not a button (and it sits inside a tappable row, where a button cannot nest)
  if (!on) return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={look}>{inner}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${rated ? "Edit your rating of" : "Rate"} ${label}`} onPress={onPress} style={look}>{inner}</Pressable>
  );
}

/** Today's meals in the design's board: date over the title, the dark calories card, then each meal (spec 009 AC-EAT-01 to 08, 13, 14). */
function Today() {
  const { data, error, loading, reload } = useLoad(loadDay, "today");
  const { message, busy, run } = useRunner(reload);
  const router = useRouter();
  const [who, setWho] = useState<string | null>(null);

  const skip = (key: string) =>
    run(async () => {
      if (!data?.base.ctx.planId) return { kind: "error", text: NO_PLAN };
      const r = await data.base.ctx.actions.skip(data.base.ctx.planId, key);
      if (!r.ok) return { kind: "error", text: planWords(r.error) };
      return { kind: "notice", text: withCookTold("Meal skipped.", await hasCook(data.base.ctx.householdId)) };
    });

  const undoSkip = (key: string) =>
    run(async () => {
      if (!data?.base.ctx.planId) return { kind: "error", text: NO_PLAN };
      const r = await data.base.ctx.actions.unskip(data.base.ctx.planId, key);
      if (!r.ok) return { kind: "error", text: planWords(r.error) };
      return { kind: "notice", text: withCookTold("Your meal is back on.", await hasCook(data.base.ctx.householdId)) };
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
  const [open, setOpen] = useState<string | null>(null);
  const kcalFor = (m: MealState) => Math.round((m.eaters.find((e) => e.personId === person?.personId) ?? m.eaters[0])?.planned?.kcal ?? 0);

  return (
    <Screen title="Today's meals" kicker={data?.date ? dayLabel(data.date) : undefined} header="tab"
      right={<Pressable accessibilityRole="button" accessibilityLabel="Open your week" hitSlop={4} onPress={() => router.push("/plan")} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" }}><Icon name="calendar" size={20} /></Pressable>}>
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

      {data?.meals.map((m) => {
        const slot = SLOT[m.card.slot] ?? m.card.slot;
        const served = !!m.mealId && SERVED.includes(m.status) && !m.card.skipped;
        const kcal = kcalFor(m);
        if (!served) {
          const expanded = open === m.card.key;
          return (
            <View key={m.card.key} style={{ backgroundColor: colors.card, borderRadius: 22, borderWidth: 1, borderColor: colors.border, marginTop: 10, paddingHorizontal: 16, paddingVertical: 12 }}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={`${slot}${m.card.skipped ? ", " + (m.card.skippedBecause === "paused" ? "paused" : "skipped") : ", " + slotTime(m.card.slot)}, ${m.card.name}, ${KCAL.format(kcal)} kcal`} onPress={() => setOpen(expanded ? null : m.card.key)}
                style={{ minHeight: 40, flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text }}>{slot}</Text>
                <Text style={{ flex: 1, fontSize: 12, color: colors.muted }}>{m.card.skipped ? (m.card.skippedBecause === "paused" ? "Paused" : "Skipped") : slotTime(m.card.slot)}</Text>
                <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{kcal ? KCAL.format(kcal) : ""}</Text>
                <RatePill on={false} rated={false} label={slot} onPress={() => undefined} />
              </Pressable>
              {expanded ? (
                <View style={{ marginTop: 6 }}>
                  <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>{m.card.name}</Text>
                  <Text style={{ fontSize: 12, color: colors.muted, marginTop: 2 }}>{m.card.eaters.map((e) => e.name).join(" · ")}</Text>
                  {m.card.lockedReason ? <Text style={{ fontSize: 12, color: colors.muted, marginTop: 6 }}>{m.card.lockedReason}</Text> : null}
                  <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                    <Chip label="Change" disabled={busy || !m.card.canChange} accessibilityLabel={`Change ${m.card.name}`} onPress={() => router.push({ pathname: "/meal/[key]", params: { key: m.card.key, plan: data.base.ctx.planId ?? "" } })} />
                    {!m.card.skipped ? <Chip label="Skip this meal" disabled={busy || !m.card.canSkip} accessibilityLabel={`Skip ${slot}`} onPress={() => void skip(m.card.key)} /> : null}
                    {m.card.canUndoSkip ? <Chip label="Undo skip" disabled={busy} accessibilityLabel={`Undo skipping ${slot}`} onPress={() => void undoSkip(m.card.key)} /> : null}
                  </View>
                </View>
              ) : null}
            </View>
          );
        }
        const waiting = m.eaters.every((e) => e.outcome === "unconfirmed");
        return (
          <View key={m.card.key} style={{ backgroundColor: colors.card, borderRadius: 22, borderWidth: 1, borderColor: colors.border, marginTop: 10, padding: 16 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={{ flex: 1, fontSize: 18, fontWeight: "800", color: colors.text }}>{slot}</Text>
              <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text }}>{kcal ? KCAL.format(kcal) : ""}</Text>
              <RatePill on rated={m.rated} label={slot} onPress={() => router.push({ pathname: "/rate/[meal]", params: { meal: m.mealId! } })} />
            </View>
            <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text, marginTop: 10 }}>{m.card.name}</Text>
            <Text style={{ fontSize: 12, color: colors.muted, marginTop: 2 }}>{m.eaters.map((e) => `${e.name} ${KCAL.format(e.planned?.kcal ?? 0)} kcal`).join(" · ")}</Text>
            <Text style={{ fontSize: 12, fontWeight: "700", marginTop: 4, color: m.locked ? colors.muted : waiting ? "#A35E00" : colors.limeDark }}>
              {m.locked ?? (waiting ? "Waiting for your confirmation" : "You can change this for 48 hours")}
            </Text>
            {m.eaters.length > 1 && !m.locked && m.eaters.some((e) => e.outcome === "unconfirmed") ? (
              <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                <Chip label="Everyone ate it" disabled={busy} accessibilityLabel="Same for everyone: ate it" onPress={() => void sameForAll(m)("full")} />
                <Chip label="Everyone skipped" disabled={busy} accessibilityLabel="Same for everyone: skipped" onPress={() => void sameForAll(m)("skipped")} />
              </View>
            ) : null}
            {m.eaters.map((e) => (
              <Answers key={e.personId} e={e} locked={!!m.locked} busy={busy} showName={m.eaters.length > 1} onPick={(x, o, sh) => void answer(m)(x, o, sh)} />
            ))}
          </View>
        );
      })}
    </Screen>
  );
}

export default fresh(Today);
