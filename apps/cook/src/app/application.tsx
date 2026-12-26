import { useCallback, useState } from "react";
import { View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { sentLabel, statusHead, statusSteps } from "@core/cook/application";
import { BackButton, Button, Card, Message, Page } from "../components";
import { readApplication, signedIn, type MyApplication } from "../cook-data";
import { useDraft } from "../draft";
import { Icon } from "../icons";
import { Text } from "../ui";
import { SUPPORT_PHONE, callSupport } from "../support-phone";
import { colors } from "../theme";

/** Board 40, Application status: the signed-in person's own application (AC-COOK-07, AC-CKR-13). */
export default function Status() {
  const router = useRouter();
  const [, fill] = useDraft();
  const [mine, setMine] = useState<MyApplication | undefined>(undefined);
  const [note, setNote] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    let live = true;
    void signedIn().then(async (yes) => {
      if (!yes) return live && (setMine(null), setNote("Sign in with your mobile number to see your application."));
      const r = await readApplication();
      if (!live) return;
      if (!r.ok) return setNote(r.message);
      setMine(r.data);
      setNote(r.data ? null : "You have not sent an application yet.");
    });
    return () => { live = false; };
  }, []));
  const title = (
    <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 12 }}>
      <BackButton />
      <Text accessibilityRole="header" style={{ flex: 1, textAlign: "center", marginRight: 44, fontSize: 16, fontWeight: "800", color: colors.text }}>Application</Text>
    </View>
  );
  if (!mine) {
    return (
      <Page>
        {title}
        <Message text={note ?? "Loading…"} />
        {mine === null ? <Button tone="green" label="Apply to join" onPress={() => router.push("/apply/1")} /> : null}
      </Page>
    );
  }
  const head = statusHead(mine.status, mine.reason);
  const steps = statusSteps(mine.status).map((s, i) => (i === 0 ? { ...s, note: sentLabel(mine.sentAt) } : s));
  return (
    <Page>
      {title}
      <Message text={note} />
      <View style={{ backgroundColor: colors.ink, borderRadius: 24, padding: 14 }}>
        <Text style={{ fontSize: 12, color: "#B9BDD0" }}>Status</Text>
        <Text style={{ fontSize: 22, fontWeight: "800", color: "#fff" }}>{head.title}</Text>
        <Text style={{ fontSize: 12, color: "#D5D8E6" }}>{head.note}</Text>
      </View>
      <Card>
        {steps.map((s, i) => (
          <View key={s.title} style={{ flexDirection: "row", gap: 12, minHeight: 46 }}>
            <View style={{ alignItems: "center" }}>
              <View accessibilityLabel={s.state === "done" ? "Done" : s.state === "now" ? "In progress" : "Not started"}
                style={{ width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: s.state === "done" ? colors.limeDark : s.state === "now" ? "#F9A825" : colors.card, borderWidth: s.state === "waiting" ? 2 : 0, borderColor: colors.borderStrong }}>
                {s.state === "done" ? <Icon name="check" size={14} color="#fff" stroke={3} /> : s.state === "now" ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.ink }} /> : null}
              </View>
              {i < steps.length - 1 ? <View style={{ flex: 1, width: 2, backgroundColor: colors.border }} /> : null}
            </View>
            <View style={{ flex: 1, paddingBottom: 10 }}>
              <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>{s.title}</Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>{s.note}</Text>
            </View>
          </View>
        ))}
      </Card>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
        {mine.status === "submitted" ? <View style={{ flex: 1 }}><Button tone="white" label="Edit application" onPress={() => { fill(mine.answers); router.push("/apply/1"); }} /></View> : null}
        {SUPPORT_PHONE ? <View style={{ flex: 1 }}><Button tone="white" label="Call support" onPress={() => void callSupport().then((ok) => { if (!ok) setNote(`Call ${SUPPORT_PHONE}.`); })} /></View> : null}
      </View>
    </Page>
  );
}
