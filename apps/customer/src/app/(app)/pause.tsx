import { withCookTold } from "@core/plan-review/told";
import { hasCook } from "../../truth";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { indiaToday } from "@core/plan-review/cutoff";
import { planWords } from "@core/plan-review/error-words";
import { pickRange, rangeSummary, type DayRange } from "@core/plan-review/month-grid";
import type { Pause } from "@core/plan-review/types";
import { Button, card, Loading, Notice, Screen } from "../../components";
import { Calendar } from "../../calendar";
import { loadPlan, NO_PLAN, useRunner } from "../../plan-data";
import { useLoad } from "../../useLoad";
import { colors, ui } from "../../theme";
import { Text } from "../../ui";
import { fresh } from "../../fresh";

const DAY = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
/** The day after the last paused day, e.g. "Mon 28 Dec". */
const resumeOn = (end: string) => DAY.format(new Date(Date.parse(`${end}T00:00:00Z`) + 86400000)).replace(",", "");

/** One existing pause: shorten it by tapping its new last day on a calendar, or cancel it. */
function PauseRow({ p, busy, onEnd }: { p: Pause; busy: boolean; onEnd: (pauseId: string, newEnd: string | null) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={card}>
      <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{rangeSummary(p.start, p.end)}</Text>
      {open ? (
        <>
          <Text style={ui.body}>Tap the new last day.</Text>
          <Calendar start={p.start} range={{ start: p.start, end: p.end }} min={p.start} max={p.end} onPick={(iso) => { setOpen(false); onEnd(p.id, iso); }} />
        </>
      ) : (
        <>
          <Button label="Shorten pause" secondary disabled={busy} onPress={() => setOpen(true)} />
          <Button label="Cancel pause" secondary disabled={busy} onPress={() => onEnd(p.id, null)} />
        </>
      )}
    </View>
  );
}

/** AC-NAT-07: the design's "Pause service": pick the days on a month calendar. Meals before their 6 pm cut-off are skipped; the cook hears once. */
function PauseScreen() {
  const { data, error, loading, reload } = useLoad(loadPlan);
  const [cook, setCook] = useState(false);
  useEffect(() => { void hasCook(data?.ctx.householdId).then(setCook); }, [data]);
  const { message, busy, run } = useRunner(reload);
  const [range, setRange] = useState<DayRange>({ start: null, end: null });

  const today = data ? indiaToday(data.ctx.now()) : null;

  const pause = () =>
    run(async () => {
      if (!range.start || !range.end) return { kind: "error", text: planWords("bad_date") };
      if (!data?.ctx.planId) return { kind: "error", text: NO_PLAN };
      const r = await data.ctx.actions.pause(data.ctx.planId, { start: range.start, end: range.end });
      if (!r.ok) return { kind: "error", text: planWords(r.error) };
      setRange({ start: null, end: null });
      return { kind: "notice", text: "Service paused." };
    });

  const endPause = (pauseId: string, newEnd: string | null) =>
    void run(async () => {
      if (!data) return { kind: "error", text: NO_PLAN };
      const r = await data.ctx.actions.endPause(pauseId, newEnd);
      if (!r.ok) return { kind: "error", text: planWords(r.error) };
      return { kind: "notice", text: "Pause updated." };
    });

  const pauses = data?.ctx.pauses ?? [];
  return (
    <Screen title="Pause service" header="bar" subtitle="Pick the days you will be away. You can resume earlier any time." back={{ href: "/plan", label: "Your week" }}
      footer={data?.ctx.householdId && today ? <Button label="Pause these days" disabled={busy || !range.start || !range.end} onPress={() => void pause()} /> : undefined}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {message ? <Notice kind={message.kind} text={message.text} /> : null}
      {data && !data.ctx.householdId ? <Text style={ui.body}>{NO_PLAN}</Text> : null}
      {data?.ctx.householdId && today ? (
        <>
          <Calendar start={today} min={today} today={today} range={range} onPick={(iso) => setRange((r) => pickRange(r, iso))} />
          <View style={{ backgroundColor: colors.limeTint, borderRadius: 18, padding: 12, marginTop: 12 }}>
            <Text accessibilityRole="alert" style={{ fontSize: 13, fontWeight: "800", color: colors.limeDark }}>{rangeSummary(range.start, range.end)}</Text>
            <Text style={{ fontSize: 12, color: colors.muted, marginTop: 2 }}>{`${withCookTold("Meals on these days are not cooked or charged.", cook, "Your cook is told.")}${range.end ? ` Service resumes ${resumeOn(range.end)}.` : ""}`}</Text>
          </View>
        </>
      ) : null}
      {pauses.length > 0 ? <Text accessibilityRole="header" style={ui.caps}>{"\n"}Your pauses</Text> : null}
      {pauses.map((p) => <PauseRow key={p.id} p={p} busy={busy} onEnd={endPause} />)}
    </Screen>
  );
}

export default fresh(PauseScreen);
