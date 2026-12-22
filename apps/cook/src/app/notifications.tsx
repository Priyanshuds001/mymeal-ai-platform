import { Pressable, View } from "react-native";
import { Card, Message, Page } from "../components";
import { Row, Small } from "../account-ui";
import { markAllRead, readNotices, useCook, type Notice } from "../cook-data";
import { Header } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

const india = (iso: string | number) => new Date(new Date(iso).getTime() + 19_800_000).toISOString();

/** Board 58, Notifications. */
export default function Notifications() {
  const { data, error, loading, reload } = useCook(readNotices);
  const today = india(Date.now()).slice(0, 10);
  const group = (title: string, items: Notice[]) =>
    items.length ? (
      <Card>
        <Small>{title}</Small>
        {items.map((n) => (
          <Row key={n.id} icon="bell" tint="#EAF5D8" title={n.message} note={india(n.created_at).slice(0, 10) === today ? india(n.created_at).slice(11, 16) : india(n.created_at).slice(0, 10)}
            end={n.read_at ? undefined : <View accessibilityLabel="Unread" style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: "#E5392F" }} />} />
        ))}
      </Card>
    ) : null;
  return (
    <Page>
      <Header title="Notifications" />
      <Pressable accessibilityRole="button" onPress={() => void markAllRead().then(reload)} style={{ alignSelf: "flex-end", minHeight: 44, justifyContent: "center" }}>
        <Text style={{ fontSize: 13, fontWeight: "800", color: "#3F7A0A" }}>Mark all read</Text>
      </Pressable>
      <Message text={error ?? (loading ? "Loading…" : data && !data.length ? "No notifications yet." : null)} />
      {group("Today", data?.filter((n) => india(n.created_at).slice(0, 10) === today) ?? [])}
      {group("Earlier", data?.filter((n) => india(n.created_at).slice(0, 10) !== today) ?? [])}
      <Text style={{ fontSize: 11, color: colors.muted, textAlign: "center", marginTop: 10 }}>Times are India time.</Text>
    </Page>
  );
}
