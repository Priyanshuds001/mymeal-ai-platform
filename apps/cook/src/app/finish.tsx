import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { missingToServe, title } from "@core/cook/visit";
import { Button, Card, Message, Page } from "../components";
import { readFiles, serveMeal } from "../cook-data";
import { sendPhoto } from "../files";
import { sendOrKeep } from "../outbox";
import { useVisit } from "../visit-state";
import { Dark, Header, Pill, Round, Tick } from "../visit-ui";
import { Text, TextInput } from "../ui";
import { colors } from "../theme";

const STAGES = ["Accepted", "Preparing", "Prepared", "Served"];

/** Board 48, Finish visit (AC-COOK-38 to 40). The database refuses a meal that was not started and logged. */
export default function Finish() {
  const router = useRouter();
  const [visit, tick] = useVisit();
  const [text, setText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const meal = visit.visit;
  const [photo, setPhoto] = useState<"none" | "sending" | "added">("none");
  const mealId = meal?.mealId;
  useEffect(() => {
    let live = true;
    void readFiles().then((r) => { if (live && r.ok) setPhoto(r.data.some((f) => f.mealId === mealId) ? "added" : "none"); });
    return () => { live = false; };
  }, [mealId]);
  if (!meal) return <Redirect href="/today" />;
  const serve = async () => {
    const missing = missingToServe(visit.serve);
    if (missing.length) return setNote(`Please confirm ${missing.join(", ")}.`);
    if (busy) return;
    setBusy(true);
    const note = text.trim();
    const r = await sendOrKeep({ clientId: `served-${meal.mealId}`, mealId: meal.mealId, label: `${title(meal.slot)} · ${meal.householdName}`, payload: { note }, kind: "served" }, () => serveMeal(meal.mealId, note));
    setBusy(false);
    if (!r.ok) return setNote(r.message);
    router.replace("/today");
  };
  const addPhoto = async () => {
    if (photo === "sending") return;
    if (photo === "added") return setNote("This meal already has a photo.");
    setPhoto("sending");
    const r = await sendPhoto("meal_photo", "camera", meal.mealId);
    setPhoto(r.ok ? "added" : "none");
    setNote(r.ok ? "Photo added." : r.message);
  };
  const row = (key: string, label: string, sub: string) => <Tick label={label} note={sub} on={visit.serve.includes(key)} onPress={() => tick("serve", key)} />;
  return (
    <Page footer={<><Message text={note} /><Button label={busy ? "Sending…" : "Mark as served"} onPress={() => void serve()} /></>}>
      <Header title="Finish visit" />
      <Dark>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ fontSize: 12, color: "#B9BDD0" }}>{title(meal.slot)} for {meal.eaters.length}{meal.area ? ` · ${meal.area}` : ""}</Text>
          <Pill text="Prepared" tone="green" />
        </View>
        <View style={{ flexDirection: "row", gap: 6, marginTop: 10 }}>
          {STAGES.map((s, i) => (
            <View key={s} style={{ flex: 1 }}>
              <Text style={{ fontSize: 11, fontWeight: i === 3 ? "800" : "500", color: i === 3 ? "#fff" : "#B9BDD0", textAlign: "center", marginBottom: 6 }}>{s}</Text>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: i < 3 ? colors.lime : "#262A40" }} />
            </View>
          ))}
        </View>
      </Dark>
      <Card>
        {row("served", `${title(meal.slot)} served`, meal.recipe?.name ?? "")}
        {row("portions", `Portions measured for ${meal.eaters.length}`, "As in the recipe")}
        {row("kitchen", "Kitchen cleaned", "Surfaces, utensils, bin")}
      </Card>
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>Add a photo of the meal</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>{photo === "added" ? "Photo added" : photo === "sending" ? "Sending…" : "Optional. Helps if there is a complaint"}</Text>
          </View>
          <Round icon="plan" label="Add a photo" onPress={() => void addPhoto()} />
        </View>
      </Card>
      <TextInput accessibilityLabel="Note for the customer, optional" value={text} onChangeText={setText} multiline maxLength={300} placeholder="Note for the customer (optional)" placeholderTextColor="#686D84"
        style={{ minHeight: 90, marginTop: 10, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 14, fontSize: 13, color: colors.text, backgroundColor: colors.card, textAlignVertical: "top" }} />
      <Pressable accessibilityRole="button" onPress={() => router.push("/help")} style={{ minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: 6 }}>
        <Text style={{ fontSize: 13, fontWeight: "800", color: "#C4281F" }}>Report a problem</Text>
      </Pressable>
    </Page>
  );
}
