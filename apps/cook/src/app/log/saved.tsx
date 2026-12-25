import { View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { Button, Card, Page } from "../../components";
import { useLog } from "../../log-state";
import { signOut } from "../../cook-data";
import { useVisit } from "../../visit-state";
import { Icon } from "../../icons";
import { Text } from "../../ui";
import { colors } from "../../theme";

/** Board 79, after the database has taken the log. */
export default function Saved() {
  const router = useRouter();
  const [, , { job }] = useLog();
  const [{ visit }] = useVisit();
  if (!visit || !job?.sent) return <Redirect href="/today" />;
  const sent = job.sent;
  return (
    <Page footer={
      <View style={{ gap: 8 }}>
        <Button label="Finish visit" onPress={() => router.replace("/finish")} />
        <Button tone="white" label="Back to today" onPress={() => router.replace("/today")} />
        <Button tone="white" label="Log out" onPress={() => void signOut().then(() => router.replace("/sign-in"))} />
      </View>
    }>
      <View style={{ alignItems: "center", marginTop: 140 }}>
        <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: colors.limeDark, alignItems: "center", justifyContent: "center" }}>
          <Icon name="check" size={44} color="#fff" stroke={3} />
        </View>
        <Text accessibilityRole="header" style={{ fontSize: 26, fontWeight: "800", color: colors.text, marginTop: 20 }}>{sent.onPhone ? "Not sent yet" : "Finished. Thank you!"}</Text>
      </View>
      <Card>
        <View style={{ alignItems: "center" }}>
          <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{visit.householdName} · all sections done</Text>
          <Text style={{ fontSize: 12, color: colors.muted }}>{sent.onPhone ? "Saved on this phone" : sent.unchecked.length ? `Saved as not checked: ${sent.unchecked.join(", ")}` : "Uploaded"}</Text>
          <Text style={{ fontSize: 12, fontWeight: "800", color: "#8A5A00" }}>{sent.signIn ? "Log out and sign in again to send it" : sent.onPhone ? "It uploads when you are connected again" : sent.stockNotSaved.length ? `Stock not saved: ${sent.stockNotSaved.join(", ")}` : "Your log is saved"}</Text>
        </View>
      </Card>
    </Page>
  );
}
