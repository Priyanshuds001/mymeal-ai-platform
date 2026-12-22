import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { clock, dayLabel } from "@core/cook/visit";
import { Button, Card, Message, Page } from "../components";
import { Facts, Row, Segments, TabHeader, Tags } from "../account-ui";
import { readJobs, useCook, type Job } from "../cook-data";
import { Pill, TabBar } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

const IN: Record<string, string[]> = { New: ["requested"], Upcoming: ["accepted", "active", "paused"], Past: ["completed"] };

/** Board 49, Job requests. */
export default function Jobs() {
  const router = useRouter();
  const [tab, setTab] = useState("New");
  const { data, error, loading } = useCook(readJobs);
  const count = data?.filter((j) => IN.New.includes(j.status)).length ?? 0;
  const jobs = data?.filter((j) => IN[tab.split(" ")[0]].includes(j.status)) ?? [];
  const label = count ? `New ${count}` : "New";
  const open = (j: Job) => router.push({ pathname: "/job", params: { id: j.id } });
  return (
    <Page footer={<TabBar active="Jobs" />}>
      <TabHeader small="Assigned by our team" title="Jobs" icon="bell" tone="yellow" label="Notifications" onPress={() => router.push("/notifications")} />
      <Message text={error ?? (loading ? "Loading your jobs…" : null)} />
      <Segments items={[label, "Upcoming", "Past"]} value={tab === "New" ? label : tab} onChange={(t) => setTab(t.split(" ")[0])} />
      {data && !jobs.length ? <Card><Text style={{ fontSize: 13, color: colors.muted }}>No {tab.toLowerCase()} jobs.</Text></Card> : null}
      {jobs.map((j) => (
        <Card key={j.id}>
          <Row title={`#${j.code}${j.area ? ` · ${j.area}` : ""}`} note={j.name ?? undefined} end={j.status === "requested" ? <Pill text="New" tone="green" /> : undefined} />
          <Facts rows={[["People", String(j.people)], ["Meals", `${j.meals.length * 7} a week`], ["Starts", dayLabel(j.start)], ["Visits", `${clock(j.visitStart)} to ${clock(j.visitEnd)}`], ["Per visit", "Set by the admin"]]} />
          <View style={{ marginVertical: 10 }}><Tags items={[...(j.avoid.length ? ["Allergy-aware"] : []), ...j.diets.map((d) => d.replace("_", "-"))]} /></View>
          {j.status === "requested" ? <Button tone="green" label="View request" onPress={() => open(j)} /> : null}
        </Card>
      ))}
      {tab === "New" && jobs.length ? <Text style={{ fontSize: 11, color: colors.muted, textAlign: "center", marginTop: 10 }}>Our team chose you for these homes. Reply soon so we can find someone else if you cannot.</Text> : null}
    </Page>
  );
}
