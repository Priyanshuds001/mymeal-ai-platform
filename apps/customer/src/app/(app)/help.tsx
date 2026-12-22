import { useCallback, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { searchTopics, ticketNumber } from "@core/support/support";
import { loadSupport } from "../../support-data";
import { Button, Loading, Notice, Screen } from "../../components";
import { Icon, type IconName } from "../../icons";
import { useLoad } from "../../useLoad";
import { colors } from "../../theme";
import { Text, TextInput } from "../../ui";
import { fresh } from "../../fresh";

const TOPIC_ICON: Record<string, IconName> = { late: "clock", quality: "bag", billing: "card", allergy: "alert" };
const PILL: Record<string, { bg: string; fg: string }> = {
  New: { bg: "#FFF1D6", fg: "#8A5A00" },
  "In review": { bg: colors.limeTint, fg: colors.limeDark },
  Closed: { bg: "#ECEEF3", fg: colors.muted },
};

/** The design's "Help and support" board (spec 013 AC-ACC-19, 23): search, four topics, My tickets, Raise a complaint. Chat is P3 and not shown. */
function Help() {
  const router = useRouter();
  const { data, error, loading, reload } = useLoad(loadSupport);
  const first = useRef(true);
  useFocusEffect(useCallback(() => { if (first.current) { first.current = false; return; } void reload(); }, [reload]));
  const [query, setQuery] = useState("");
  const topics = searchTopics(query);

  return (
    <Screen title="Help and support" header="bar" back={{ href: "/profile", label: "Profile" }} footer={<Button label="Raise a complaint" onPress={() => router.push("/complaint" as never)} />}>
      <View style={{ marginTop: 12, minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.card, borderRadius: 24, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16 }}>
        <Icon name="search" size={18} color={colors.muted} />
        <TextInput accessibilityLabel="Search help" placeholder="Search help" placeholderTextColor={colors.muted} value={query} onChangeText={setQuery} maxLength={60} style={{ flex: 1, fontSize: 14, color: colors.text, minHeight: 44 }} />
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 12 }}>
        {topics.map((t) => {
          const danger = t.id === "allergy";
          return (
            <Pressable key={t.id} accessibilityRole="button" accessibilityLabel={t.title} onPress={() => router.push({ pathname: "/complaint", params: { category: t.category } } as never)}
              style={{ width: "48%", minHeight: 76, borderRadius: 20, padding: 14, justifyContent: "space-between", backgroundColor: danger ? "#FDE8E8" : colors.card, borderWidth: 1, borderColor: danger ? "#F3C4C4" : colors.border }}>
              <Icon name={TOPIC_ICON[t.id] ?? "shield"} size={20} color={danger ? colors.errorText : colors.limeDark} />
              <Text style={{ fontSize: 13, fontWeight: "800", color: danger ? colors.errorText : colors.text, marginTop: 8 }}>{t.title}</Text>
            </Pressable>
          );
        })}
        {topics.length === 0 ? <Text accessibilityLiveRegion="polite" style={{ fontSize: 13, color: colors.muted }}>Nothing matches that. Raise a complaint and our team will help.</Text> : null}
      </View>

      <View style={{ backgroundColor: colors.card, borderRadius: 28, borderWidth: 1, borderColor: colors.border, padding: 16, marginTop: 12 }}>
        <Text accessibilityRole="header" style={{ fontSize: 12, fontWeight: "700", color: colors.muted, letterSpacing: 0.5 }}>MY TICKETS</Text>
        {loading && !data ? <Loading /> : null}
        {error ? <Notice kind="error" text={error} /> : null}
        {data && data.tickets.length === 0 ? <Text style={{ fontSize: 13, color: colors.muted, marginTop: 10 }}>No tickets yet. If something went wrong, raise a complaint and it will show here.</Text> : null}
        {data?.tickets.map((t, i) => (
          <View key={t.ticketNo} accessible accessibilityLabel={`${t.detail}, ticket ${ticketNumber(t.ticketNo)}, ${t.status}`}
            style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, marginTop: i ? 0 : 8 }}>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={2} style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{t.detail}</Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>{ticketNumber(t.ticketNo)}</Text>
            </View>
            <View style={{ backgroundColor: PILL[t.status].bg, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3 }}><Text style={{ fontSize: 11, fontWeight: "700", color: PILL[t.status].fg }}>{t.status}</Text></View>
          </View>
        ))}
      </View>

    </Screen>
  );
}

export default fresh(Help);
