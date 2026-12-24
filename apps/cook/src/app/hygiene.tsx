import { View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { title } from "@core/cook/visit";
import { readyCount } from "@core/cook/visit";
import { Button, Card, Message, Page } from "../components";
import { CHECKS } from "../sample";
import { useVisit } from "../visit-state";
import { Dark, Header, Tick } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

/** Board 44, Hygiene checklist. */
export default function Hygiene() {
  const router = useRouter();
  const [visit, tick] = useVisit();
  const meal = visit.visit;
  if (!meal) return <Redirect href="/today" />;
  const checks = readyCount(CHECKS.map((c) => c.key), visit.checks);
  return (
    <Page footer={<Button label={checks.left ? `${checks.left} still to tick` : "Confirm and continue"} disabled={checks.left > 0} onPress={() => router.back()} />}>
      <Header title="Hygiene checklist" />
      <Dark>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: "#fff" }}>{title(meal.slot)} for {meal.eaters.length}{meal.area ? ` · ${meal.area}` : ""}</Text>
          <Text style={{ fontSize: 12, color: "#B9BDD0" }}>{checks.done} of {checks.total} done</Text>
        </View>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: "#262A40", marginTop: 8 }}><View style={{ height: 6, borderRadius: 3, backgroundColor: colors.lime, width: `${(checks.done / checks.total) * 100}%` }} /></View>
      </Dark>
      <Card>
        {CHECKS.map((c) => <Tick key={c.key} label={c.title} note={c.key === "separate" ? (meal.avoid.length ? `This home has an allergy: ${meal.avoid.join(", ")}` : undefined) : c.note} warning={c.warning} on={visit.checks.includes(c.key)} onPress={() => tick("checks", c.key)} />)}
      </Card>
      <Text style={{ fontSize: 12, color: colors.muted, textAlign: "center", marginTop: 10 }}>This checklist is not sent to our team yet.</Text>
    </Page>
  );
}
