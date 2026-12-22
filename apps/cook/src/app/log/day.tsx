import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { Button, Message, Page } from "../../components";
import { Pill } from "../../visit-ui";
import { Icon } from "../../icons";
import { Text } from "../../ui";
import { colors } from "../../theme";

const EXAMPLE = "Example only. These are not your visits.";

/** Board 71, the day after logging, offline, with a fasting note. */
export default function Day() {
  const router = useRouter();
  const meal = (name: string, state: string, tone: "grey" | "green" | "amber", family: string, right: string) => (
    <View style={{ marginTop: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{name}</Text>
        <Pill text={state} tone={tone} />
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 6, padding: 12, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: state === "LOGGED" ? colors.limeTint : colors.card }}>
        <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{family[0]}</Text>
        <Text style={{ flex: 1, fontSize: 13, fontWeight: "700", color: colors.text }}>{family}</Text>
        <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted }}>{right}</Text>
      </View>
    </View>
  );
  return (
    <Page>
      <Message text={EXAMPLE} />
      <View style={{ backgroundColor: colors.ink, borderRadius: 26, padding: 14 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ fontSize: 11, color: "#B9BDD0" }}>Thu 17 Dec · 7:30 pm</Text>
          <Pressable accessibilityRole="link" hitSlop={12} onPress={() => router.replace("/sign-in")}><Text style={{ fontSize: 11, fontWeight: "800", color: "#fff" }}>Log out</Text></Pressable>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginTop: 8 }}>
          <View style={{ width: 58, height: 58, borderRadius: 29, borderWidth: 6, borderColor: colors.lime, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: 14, fontWeight: "800", color: "#fff" }}>1/3</Text>
          </View>
          <View>
            <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: "800", color: "#fff" }}>Namaste, Meena</Text>
            <Text style={{ fontSize: 12, color: "#B9BDD0" }}>1 meal left today</Text>
          </View>
        </View>
      </View>
      {meal("Breakfast", "SKIPPED", "grey", "Mehta Couple", "Time over")}
      {meal("Lunch", "LOGGED", "green", "Kulkarni Family", "Logged")}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 14 }}>
        <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>Dinner</Text>
        <Pill text="NOW" tone="amber" />
        <Text style={{ flex: 1, textAlign: "right", fontSize: 12, color: colors.muted }}>Due by 10:00 pm</Text>
      </View>
      <View style={{ marginTop: 6, padding: 12, borderRadius: 20, borderWidth: 2, borderColor: "#E5392F", backgroundColor: colors.card }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Icon name="users" size={22} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>Sharma Family</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>D-305 · 4 members: Sunil, Anita, Riya, Veer</Text>
          </View>
        </View>
        <View style={{ backgroundColor: "#FFF1CF", borderRadius: 12, padding: 10, marginVertical: 10 }}>
          <Text style={{ fontSize: 12, color: "#6B4700" }}>Anita is fasting (upvas): nothing but fasting food for her at this meal.</Text>
        </View>
        <Button tone="green" label="Start dinner" onPress={() => router.push("/log/leftovers")} />
      </View>
    </Page>
  );
}
