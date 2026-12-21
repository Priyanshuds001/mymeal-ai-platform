import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { planWords } from "@core/plan-review/error-words";
import { parseDayInput } from "@core/plan-review/day-input";
import type { Pause } from "@core/plan-review/types";
import { Button, card, Loading, Notice, Screen } from "../../components";
import { dayLabel, loadPlan, NO_PLAN, useRunner } from "../../plan-data";
import { useLoad } from "../../useLoad";
import { colors, ui } from "../../theme";

const HINT = "Type the day as day/month/year, for example 25/12/2026.";
const BAD_DAYS = "Please give both days as day/month/year, for example 25/12/2026.";

function PauseRow({ p, busy, onEnd }: { p: Pause; busy: boolean; onEnd: (pauseId: string, newEnd: string | null) => void }) {
  const [text, setText] = useState("");
  return (
    <View style={card}>
      <Text style={{ fontSize: 16, fontWeight: "600", color: colors.text }}>{dayLabel(p.start)} to {dayLabel(p.end)}</Text>
      <Text style={ui.label}>New last day</Text>
      <TextInput accessibilityLabel="New last day" value={text} onChangeText={setText} placeholder="25/12/2026" keyboardType="numbers-and-punctuation" style={ui.input} />
      <Button label="Shorten pause" secondary disabled={busy} onPress={() => onEnd(p.id, text)} />
      <Button label="Cancel pause" secondary disabled={busy} onPress={() => onEnd(p.id, null)} />
    </View>
  );
}

/** AC-NAT-07: pause the service for a range of days, or shorten or cancel a pause. Meals before their 6 pm cut-off are skipped; the cook hears once. */
export default function PauseScreen() {
  const { data, error, loading, reload } = useLoad(loadPlan);
  const { message, setMessage, busy, run } = useRunner(reload);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");

  const pause = () =>
    run(async () => {
      const s = parseDayInput(start);
      const e = parseDayInput(end);
      if (!s || !e) return { kind: "error", text: BAD_DAYS };
      if (!data?.ctx.planId) return { kind: "error", text: NO_PLAN };
      const r = await data.ctx.actions.pause(data.ctx.planId, { start: s, end: e });
      if (!r.ok) return { kind: "error", text: planWords(r.error) };
      setStart("");
      setEnd("");
      return { kind: "notice", text: "Service paused." };
    });

  const endPause = (pauseId: string, newEnd: string | null) => {
    const parsed = newEnd === null ? null : parseDayInput(newEnd);
    if (newEnd !== null && !parsed) {
      setMessage({ kind: "error", text: BAD_DAYS });
      return;
    }
    void run(async () => {
      if (!data) return { kind: "error", text: NO_PLAN };
      const r = await data.ctx.actions.endPause(pauseId, parsed);
      if (!r.ok) return { kind: "error", text: planWords(r.error) };
      return { kind: "notice", text: "Pause updated." };
    });
  };

  const pauses = data?.ctx.pauses ?? [];
  return (
    <Screen title="Pause service" subtitle="Meals before their 6 pm cut-off are skipped. A pause can last up to 30 days." back={{ href: "/plan", label: "Your week" }}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {message ? <Notice kind={message.kind} text={message.text} /> : null}
      {data && !data.ctx.householdId ? <Text style={ui.body}>{NO_PLAN}</Text> : null}
      {data?.ctx.householdId ? (
        <View style={card}>
          <Text style={ui.body}>{HINT}</Text>
          <Text style={ui.label}>First day</Text>
          <TextInput accessibilityLabel="First day" value={start} onChangeText={setStart} placeholder="25/12/2026" keyboardType="numbers-and-punctuation" style={ui.input} />
          <Text style={ui.label}>Last day</Text>
          <TextInput accessibilityLabel="Last day" value={end} onChangeText={setEnd} placeholder="30/12/2026" keyboardType="numbers-and-punctuation" style={ui.input} />
          <Button label="Pause service" disabled={busy} onPress={() => void pause()} />
        </View>
      ) : null}
      {pauses.length > 0 ? <Text accessibilityRole="header" style={{ fontSize: 18, fontWeight: "700", color: colors.text, marginTop: 32 }}>Your pauses</Text> : null}
      {pauses.map((p) => <PauseRow key={p.id} p={p} busy={busy} onEnd={endPause} />)}
    </Screen>
  );
}
