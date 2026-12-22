import { useEffect, useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { savedLine, withWaiting } from "@core/cook/offline";
import { clock, dayLabel, readyCount, title, portions } from "@core/cook/visit";
import { sendOrKeep, useWaiting } from "../../outbox";
import { Button, Card, Message, Page } from "../../components";
import { Icon } from "../../icons";
import { readVisit, startMeal, useCook } from "../../cook-data";
import { useLog } from "../../log-state";
import { useVisit } from "../../visit-state";
import { CHECKS } from "../../sample";
import { Dark, Header, LinkCard, Pill, Plate, Warning } from "../../visit-ui";
import { Text } from "../../ui";
import { colors } from "../../theme";

/** Boards 42 (an ordinary day) and 46 (a fasting day). No health condition is ever shown here (AC-COOK-19, 20). */
export default function Visit() {
  const id = useLocalSearchParams<{ id: string }>().id;
  const router = useRouter();
  const [state, , open] = useVisit();
  const [, , { begin }] = useLog();
  const waiting = useWaiting();
  const { data: read, error, loading, reload, savedAt } = useCook(() => readVisit(id), `${id}:${waiting.length}`);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => { if (read) open(read); }, [read, open]);
  const data = read ? withWaiting(read, waiting) : undefined;

  if (!data) return <Page><Header title="Visit details" /><Message text={error ?? (loading ? "Loading the visit…" : "This visit could not be opened.")} /></Page>;
  const ready = readyCount(data.ingredients.map((i) => i.id), state.ingredients);
  const checks = readyCount(CHECKS.map((c) => c.key), state.checks);
  const upvas = data.fasting.length > 0;
  const log = () => { begin(data.mealId); router.push("/log/leftovers"); };
  const startNow = async () => {
    const at = new Date().toISOString();
    const r = await sendOrKeep({ clientId: `start-${data.mealId}`, mealId: data.mealId, label: `${title(data.slot)} · ${data.householdName}`, payload: {}, kind: "start", at }, () => startMeal(data.mealId));
    if (!r.ok) return setNote(r.message);
    setNote("kept" in r ? "Saved on this phone. Log the meal when it is ready." : "Started. Log the meal when it is ready.");
    if (!("kept" in r)) reload();
  };
  const footer =
    data.status === "served" ? <Message text="This meal is served." />
    : data.status === "skipped" ? <Message text="The family skipped this meal." />
    : data.status === "preparing" || data.status === "prepared"
      ? <Button label={data.logged ? "Finish visit" : "Log this meal"} onPress={data.logged ? () => router.push("/finish") : log} />
      : <Button label="Start preparing" onPress={() => void startNow()} />;
  return (
    <Page offline={!!savedAt} footer={footer}>
      <Header title="Visit details" />
      <Message text={note ?? error ?? (savedAt ? savedLine(savedAt) : data.changed ? "The family changed this meal after confirming it. Check the recipe again." : null)} />
      <Dark>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ fontSize: 12, color: "#B9BDD0" }}>{dayLabel(data.day)} · {clock(data.visitStart)} to {clock(data.visitEnd)}</Text>
          <Pill text={upvas ? "Upvas day" : "Accepted"} tone={upvas ? "amber" : "green"} />
        </View>
        <Text style={{ fontSize: 24, fontWeight: "800", color: "#fff", marginTop: 8 }}>{title(data.slot)} for {data.eaters.length}</Text>
        <Text style={{ fontSize: 13, color: "#D5D8E6", marginTop: 4 }}>{data.recipe?.name ?? "No recipe is set for this meal."}</Text>
      </Dark>
      <Card>
        {data.eaters.map((e) => (
          <View key={e.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4 }}>
            <Plate size={32} />
            <Text style={{ flex: 1, fontSize: 14, fontWeight: "700", color: colors.text }}>{e.name}{data.fasting.some((f) => f.name === e.name) ? " · fasting" : ""}</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>{portions(e.portion)}</Text>
          </View>
        ))}
      </Card>
      {data.fasting.map((f) => (
        <Card key={`${f.name}-${f.type}`}>
          <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, textTransform: "uppercase", marginBottom: 8 }}>Upvas rules for {f.name}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {[f.type === "fruits_milk" ? "Fruit and milk only" : "Upvas food only", ...(f.rockSalt ? ["Rock salt only"] : []), "Separate utensils"].map((r) => <Pill key={r} text={r} tone="grey" />)}
          </View>
        </Card>
      ))}
      <Card>
        <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
          <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.limeTint, alignItems: "center", justifyContent: "center" }}><Icon name="home" size={18} color={colors.limeDark} /></View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>{data.householdName} · {data.code}{data.area ? ` · ${data.area}` : ""}</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>{data.address ? `${data.address.line}${data.address.notes ? ` · ${data.address.notes}` : ""}` : "The address has not been added. Ask the admin team."}</Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
          {[["Directions", () => (data.address ? void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(data.address.line)}`) : setNote("There is no address yet."))] as const,
            ["Contact via support", () => router.push({ pathname: "/help", params: { topic: "household", home: data.code } })] as const].map(([label, press]) => (
            <Pressable key={label} accessibilityRole="button" onPress={press} style={{ flex: 1, minHeight: 40, borderRadius: 20, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 }}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: colors.text, textAlign: "center" }}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </Card>
      {data.avoid.length ? <Warning tone="red" bold={`Allergy: ${data.avoid.join(", ")}.`} text="Separate utensils, no shared oil." /> : null}
          {data.note ? <Warning tone="amber" bold="Note from the home:" text={data.note} /> : null}
      <LinkCard title="Ingredients" note="Confirm what is ready" pill={`${ready.done} of ${ready.total}`} onPress={() => router.push("/ingredients")} />
      <LinkCard title="Check stock" note="Tell the family what is low" pill="Open" tone="green" onPress={() => router.push("/stock-check")} />
      <LinkCard title="Hygiene checklist" note="Before you start cooking" pill={`${checks.done} of ${checks.total}`} onPress={() => router.push("/hygiene")} />
      {data.recipe ? <LinkCard title="Recipe and quantities" note={`Serves ${data.eaters.length}${data.recipe.minutes ? ` · ${data.recipe.minutes} min` : ""}`} pill="Open" tone="green" onPress={() => router.push("/recipe")} /> : null}
    </Page>
  );
}
