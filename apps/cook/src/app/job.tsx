import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { clock, dayLabel } from "@core/cook/visit";
import { Button, Card, Chips, Message, Page } from "../components";
import { Facts, Small, Tags } from "../account-ui";
import { answerJob, readJobs, useCook } from "../cook-data";
import { Dark, Header } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

const REASONS = ["Not available those days", "Too far", "Already full", "Other"];

/** Board 50, Job request detail. No address before accepting and never health details (spec 008). */
export default function Job() {
  const router = useRouter();
  const { id, decline } = useLocalSearchParams<{ id: string; decline?: string }>();
  const { data, error, loading } = useCook(readJobs, id);
  const [note, setNote] = useState<string | null>(null);
  const [declining, setDeclining] = useState(decline === "1");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const job = data?.find((j) => j.id === id);
  if (!job || job.status !== "requested") {
    return <Page><Header title="Job request" /><Message text={error ?? (loading ? "Loading…" : "This request is no longer waiting for an answer.")} /></Page>;
  }
  const answer = async (accept: boolean) => {
    if (busy) return;
    if (!accept && !reason) return setNote("Choose why you cannot take this job.");
    setBusy(true);
    const r = await answerJob(job.id, accept, accept ? undefined : reason);
    setBusy(false);
    if (!r.ok) return setNote(r.message);
    router.replace("/jobs");
  };
  const needs = [...job.avoid.map((a) => `Allergy: ${a}`), ...job.diets.map((d) => d.replace("_", "-")), `Cook for ${job.people}`, ...(job.fasting ? ["Cook upvas food on fasting days"] : [])];
  return (
    <Page footer={
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}><Button tone="white" label={declining ? "Send decline" : "Decline"} onPress={() => (declining ? void answer(false) : setDeclining(true))} /></View>
        <View style={{ flex: 2 }}><Button tone="green" label="Accept job" onPress={() => void answer(true)} /></View>
      </View>
    }>
      <Header title="Job request" />
      <Message text={note} />
      <Dark>
        <Text style={{ fontSize: 12, color: "#B9BDD0" }}>Chosen for you by our team</Text>
        <Text style={{ fontSize: 22, fontWeight: "800", color: "#fff" }}>#{job.code}{job.area ? ` · ${job.area}` : ""}</Text>
        <Text style={{ fontSize: 12, color: "#B9BDD0" }}>{job.people} {job.people === 1 ? "person" : "people"} · starts {dayLabel(job.start)}</Text>
      </Dark>
      {declining ? <Card><Small>Why can you not take it?</Small><Chips items={REASONS} chosen={[reason]} onPress={setReason} /></Card> : null}
      <Card><Facts rows={[["Meals", `${job.meals.length * 7} a week, ${job.meals.length} a day`], ["Visits", `${clock(job.visitStart)} to ${clock(job.visitEnd)}`], ["Per visit", "Set by the admin"]]} /></Card>
      <Card>
        <Small>They need a cook who can</Small>
        <Tags items={needs} />
        <Text style={{ fontSize: 11, color: colors.muted, marginTop: 8 }}>You see recipes and prep notes only, never health details.</Text>
      </Card>
      {job.dishes?.length ? <Card><Small>Sample dishes</Small><Tags items={job.dishes} /></Card> : null}
      <Text style={{ fontSize: 11, color: colors.muted, textAlign: "center", marginTop: 10 }}>You will see the full address after you accept.</Text>
    </Page>
  );
}
