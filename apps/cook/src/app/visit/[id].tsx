import { useEffect, useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { savedLine, withWaiting } from "@core/cook/offline";
import { allergyTick, clock, dayLabel, finishedNote, missingToStart, readyCount, title, portions, visitState, homeColor } from "@core/cook/visit";
import { sendOrKeep, useWaiting } from "../../outbox";
import { Button, Card, Message, Page } from "../../components";
import { Icon } from "../../icons";
import { readReadyItems, readVisit, startMeal, useCook } from "../../cook-data";
import { useLog } from "../../log-state";
import { useVisit } from "../../visit-state";
import { CHECKS } from "../../sample";
import { AcceptAllergy, Dark, Header, LinkCard, Pill, Plate, Warning } from "../../visit-ui";
import { Text } from "../../ui";
import { colors } from "../../theme";

/** Boards 42 (an ordinary day) and 46 (a fasting day). No health condition is ever shown here (AC-COOK-19, 20). */
export default function Visit() {
  const id = useLocalSearchParams<{ id: string }>().id;
  const router = useRouter();
  const [state, tick, open] = useVisit();
  const [, , { begin }] = useLog();
  const waiting = useWaiting();
  const { data: read, error, loading, reload, savedAt } = useCook(() => readVisit(id), `${id}:${waiting.length}`);
  const [note, setNote] = useState<string | null>(null);
  const [placeNote, setPlaceNote] = useState<string | null>(null);
  useEffect(() => { if (read) open(read); }, [read, open]);
  const data = read ? withWaiting(read, waiting) : undefined;
  const { data: sent } = useCook(readReadyItems);
  const bought = sent?.find((h) => h.code === data?.code)?.items.length ?? 0;

  if (!data) return <Page><Header title="Visit details" /><Message text={error ?? (loading ? "Loading the visit…" : "This visit could not be opened.")} /></Page>;
  const ready = readyCount(data.ingredients.map((i) => i.id), state.ingredients);
  // until this visit is the open one, the ticks belong to another meal
  const ticked = state.visit?.mealId === data.mealId ? state.checks : [];
  const checks = readyCount(CHECKS.map((c) => c.key), ticked);
  const missing = missingToStart(data.avoid, CHECKS.map((c) => c.key), ticked);
  const finished = state.visit?.mealId === data.mealId ? finishedNote(data.ingredients, state.out) : null;
  const upvas = data.fasting.length > 0;
  const log = () => { begin(data.mealId); router.push("/log/leftovers"); };
  // the full address when there is one, else the area; the note sits by the button so it is seen
  const directions = () => {
    const place = data.address?.line ?? data.area;
    if (!place) return setPlaceNote("This home has not added an address yet. Ask the admin team.");
    setPlaceNote(data.address ? null : "No full address yet, so the map shows the area only.");
    void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`).catch(() => setPlaceNote("The map could not be opened."));
  };
  const startNow = async () => {
    if (missing.length) return;
    const at = new Date().toISOString();
    const r = await sendOrKeep({ clientId: `start-${data.mealId}`, mealId: data.mealId, label: `${title(data.slot)} · ${data.householdName}`, payload: {}, kind: "start", at }, () => startMeal(data.mealId));
    if (!r.ok) return setNote(r.message);
    setNote("kept" in r ? "Saved on this phone. Log the meal when it is ready." : "Started. Log the meal when it is ready.");
    if (!("kept" in r)) reload();
  };
  const footer =
    data.status === "served" ? <Message text="This meal is served." />
    : data.status === "skipped" ? <Message text="The family skipped this meal." />
    : visitState(data, data.day, new Date()) === "time_over" ? <Message text="The time for this visit is over, so it shows as skipped." />
    : data.status === "preparing" || data.status === "prepared"
      ? <Button label={data.logged ? "Finish visit" : "Log this meal"} onPress={data.logged ? () => router.push("/finish") : log} />
      : (
        <>
          {finished ? <Warning tone="amber" bold="Stock:" text={finished} /> : null}
          <Message text={missing.length ? `Before you start: ${missing.join(", then ")}.` : null} />
          <Button label="Start preparing" disabled={missing.length > 0} onPress={() => void startNow()} />
        </>
      );
  return (
    <Page offline={!!savedAt} footer={footer}>
      <Header title="Visit details" />
      <Message text={note ?? error ?? (savedAt ? savedLine(savedAt) : data.changed ? "The family changed this meal after confirming it. Check the recipe again." : null)} />
      <Dark>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <Text style={{ flex: 1, fontSize: 12, color: "#B9BDD0" }}>{dayLabel(data.day)} · {clock(data.visitStart)} to {clock(data.visitEnd)}</Text>
          <Pill text={upvas ? "Upvas day" : "Accepted"} tone={upvas ? "amber" : "green"} />
        </View>
        <Text style={{ fontSize: 24, fontWeight: "800", color: "#fff", marginTop: 8 }}>{title(data.slot)} for {data.eaters.length}</Text>
        <Text style={{ fontSize: 13, color: "#D5D8E6", marginTop: 4 }}>{data.recipe?.name ?? "No recipe is set for this meal."}</Text>
      </Dark>
      <Card>
        {data.eaters.map((e) => (
          <View key={e.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4 }}>
            <Plate size={32} dish={data.recipe?.name} />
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
      <Card accent={homeColor(data.code)}>
        <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
          <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.limeTint, alignItems: "center", justifyContent: "center" }}><Icon name="home" size={18} color={colors.limeDark} /></View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>{data.householdName} · {data.code}{data.area ? ` · ${data.area}` : ""}</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>{data.address ? `${data.address.line}${data.address.notes ? ` · ${data.address.notes}` : ""}` : "The address has not been added. Ask the admin team."}</Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
          {[["Directions", directions] as const,
            ["Contact via support", () => router.push({ pathname: "/help", params: { topic: "household", home: data.code } })] as const].map(([label, press]) => (
            <Pressable key={label} accessibilityRole="button" onPress={press} style={{ flex: 1, minHeight: 40, borderRadius: 20, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 }}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: colors.text, textAlign: "center" }}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {placeNote ? <Text accessibilityRole="alert" style={{ fontSize: 12, color: "#7A5200", marginTop: 8 }}>{placeNote}</Text> : null}
      </Card>
      {data.avoid.length ? <Warning tone="red" bold={`Allergy: ${data.avoid.join(", ")}.`} text="Separate utensils, no shared oil." /> : null}
      {data.avoid.length && (data.status === "scheduled" || data.status === "cook_accepted") ? <AcceptAllergy on={ticked.includes(allergyTick(data.avoid))} onPress={() => tick("checks", allergyTick(data.avoid))} /> : null}
          {data.note ? <Warning tone="amber" bold="Note from the home:" text={data.note} /> : null}
      <LinkCard title="Ingredients" note="Confirm what is ready" pill={`${ready.done} of ${ready.total}`} tone={ready.left ? "amber" : "green"} onPress={() => router.push("/ingredients")} />
      <LinkCard title="Stock list" note={bought ? "Refilled and newly bought items" : "Nothing new sent by this home"} pill={bought ? `${bought} item${bought === 1 ? "" : "s"}` : "Open"} tone="green" onPress={() => router.push("/ready-items")} />
      <LinkCard title="Check stock" note="Tell the family what is low" pill="Open" tone="green" onPress={() => router.push("/stock-check")} />
      <LinkCard title="Hygiene checklist" note="Before you start cooking" pill={`${checks.done} of ${checks.total}`} tone={checks.left ? "amber" : "green"} onPress={() => router.push("/hygiene")} />
      {data.recipe ? <LinkCard title="Recipe and quantities" note={`Serves ${data.eaters.length}${data.recipe.minutes ? ` · ${data.recipe.minutes} min` : ""}`} pill="Open" tone="green" onPress={() => router.push("/recipe")} /> : null}
    </Page>
  );
}
