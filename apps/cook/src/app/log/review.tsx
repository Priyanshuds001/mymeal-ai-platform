import { Pressable, View } from "react-native";
import { useState } from "react";
import { Redirect, useRouter } from "expo-router";
import { logPayload, review } from "@core/cook/log";
import { title as cap } from "@core/cook/visit";
import { saveLog } from "../../cook-data";
import { keepLog } from "../../outbox";
import { useVisit } from "../../visit-state";
import { Button, Message, Page } from "../../components";
import { useLog } from "../../log-state";
import { Box, Heading, LogHeader } from "../../log-ui";
import { Text } from "../../ui";
import { colors } from "../../theme";

const STEPS = [["1 · Leftovers", "/log/leftovers"], ["2 · Made today", "/log/dishes"], ["3 · Stock", "/log/stock"], ["4 · Notes", "/log/notes"]] as const;

/** Board 78, check everything (AC-COOK-33). */
export default function Review() {
  const router = useRouter();
  const [log, , { job, done }] = useLog();
  const [{ visit }] = useVisit();
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!visit || job?.mealId !== visit.mealId) return <Redirect href="/today" />;
  const names = Object.fromEntries([["unsure", "Not sure"], ...visit.members.map((m) => [m.id, m.name]), ...visit.ingredients.map((i) => [i.id, i.name])]);
  const lines = review(log, names);
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    const payload = logPayload(log);
    const r = await saveLog(job.clientId, job.mealId, payload);
    const kept = !r.ok && !r.refused && (await keepLog({ clientId: job.clientId, mealId: job.mealId, label: `${cap(visit.slot)} · ${visit.householdName}`, payload }).catch(() => false));
    setBusy(false);
    if (!r.ok && !kept) return setNote(`Not sent. ${r.message} Your answers are still here.`);
    done(r.ok ? r.data : { unchecked: [], stockNotSaved: [], onPhone: true });
    router.replace("/log/saved");
  };
  return (
    <Page footer={<><Message text={note} /><Button label={busy ? "Sending…" : "Confirm and submit"} onPress={() => void submit()} /></>}>
      <LogHeader step={4} />
      <Heading title="Check everything" />
      {STEPS.map(([title, path], i) => (
        <Box key={title}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ fontSize: 11, fontWeight: "800", color: "#3F7A0A", textTransform: "uppercase" }}>{i === 1 ? `${title} (${cap(visit.slot)})` : title}</Text>
            <Pressable accessibilityRole="link" accessibilityLabel={`Edit ${title}`} hitSlop={12} onPress={() => router.push(path)}>
              <Text style={{ fontSize: 13, fontWeight: "800", color: "#3F7A0A" }}>Edit</Text>
            </Pressable>
          </View>
          <Text style={{ fontSize: 13, color: colors.text, marginTop: 4 }}>{lines[i]}</Text>
        </Box>
      ))}
    </Page>
  );
}
