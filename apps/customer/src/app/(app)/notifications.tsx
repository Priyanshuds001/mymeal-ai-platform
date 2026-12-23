import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { groupNotices, noticeRoute, timeLabel, type NoticeKind, type NoticeRow } from "@core/account/notifications";
import { Loading, Notice, Screen } from "../../components";
import { Icon, type IconName } from "../../icons";
import { supabase } from "../../supabase";
import { useLoad } from "../../useLoad";
import { colors } from "../../theme";
import { Text } from "../../ui";
import { fresh } from "../../fresh";
import { useFocusRefresh } from "../../bell";

const KIND: Record<NoticeKind, { icon: IconName; bg: string; fg: string }> = {
  cook: { icon: "users", bg: colors.limeTint, fg: colors.limeDark },
  meal: { icon: "bag", bg: colors.limeTint, fg: colors.limeDark },
  plan: { icon: "calendar", bg: colors.limeTint, fg: colors.limeDark },
  nutrition: { icon: "leaf", bg: "#FFF1D6", fg: "#A8651A" },
  payment: { icon: "card", bg: colors.track, fg: colors.text },
};
const OTHER = { icon: "bell" as IconName, bg: colors.track, fg: colors.text };

async function loadNotices() {
  const r = await supabase.from("notifications").select("id,message,kind,target,read_at,created_at").order("created_at", { ascending: false }).limit(100);
  if (r.error) { console.warn("notifications read failed", r.error.code); throw new Error("load_failed"); }
  return (r.data ?? []) as NoticeRow[];
}

/** The design's Notifications board: grouped Today / Earlier, a round icon, the notice, its time and a green dot while unread. */
/** A notice is stored as one message. The board shows a bold first sentence over a muted second line, so split at the first full stop. */
function split(message: string): { title: string; detail: string } {
  const m = /^(.+?[.!?])\s+(.+)$/s.exec(message.trim());
  return m ? { title: (m[1] ?? message).replace(/[.]$/, ""), detail: (m[2] ?? "").replace(/[.]$/, "") } : { title: message.replace(/[.]$/, ""), detail: "" };
}

function Notifications() {
  const router = useRouter();
  const { data, error, loading, reload } = useLoad(loadNotices, "notices");
  const [problem, setProblem] = useState<string | null>(null);
  // new notices appear while this screen stays open
  const refresh = useCallback(() => void reload(), [reload]);
  useFocusRefresh(refresh);
  const now = new Date();
  const unread = data?.filter((n) => n.read_at === null).length ?? 0;

  async function markAll() {
    setProblem(null);
    try {
      const r = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
      if (r.error) throw r.error;
      await reload();
    } catch {
      setProblem("We could not mark these as read. Please try again.");
    }
  }

  async function open(n: NoticeRow) {
    setProblem(null);
    if (n.read_at === null) {
      try {
        const r = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id);
        if (r.error) throw r.error;
      } catch {
        setProblem("We could not mark that as read. Please try again.");
      }
    }
    const to = noticeRoute(n);
    if (to) router.push(to as never);
    else await reload();
  }

  return (
    <Screen
      title="Notifications"
      header="bar"
      right={unread > 0 ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Mark all notifications as read" onPress={() => void markAll()} hitSlop={12} style={{ minHeight: 44, justifyContent: "center" }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: colors.limeDark }}>Mark all read</Text>
        </Pressable>
      ) : null}
    >
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {problem ? <Notice kind="error" text={problem} /> : null}
      {data && data.length === 0 ? <Text style={{ fontSize: 13, color: colors.muted, marginTop: 16 }}>Nothing new yet. Notices about your cook, meals and plan will show here.</Text> : null}
      {data ? groupNotices(data, now).map((g) => (
        <View key={g.title} style={{ backgroundColor: colors.card, borderRadius: 28, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4, marginTop: 14 }}>
          <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, letterSpacing: 0.5 }}>{g.title.toUpperCase()}</Text>
          {g.rows.map((n, i) => {
            const k = n.kind ? KIND[n.kind] : OTHER;
            const text = split(n.message);
            return (
              <Pressable key={n.id} accessibilityRole="button" accessibilityLabel={`${n.message}. ${timeLabel(n.created_at, now)}${n.read_at === null ? ". Unread" : ""}`} onPress={() => void open(n)}
                style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: i === g.rows.length - 1 ? 0 : 1, borderBottomColor: colors.border }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: k.bg, alignItems: "center", justifyContent: "center" }}>
                  <Icon name={k.icon} size={18} color={k.fg} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{text.title}</Text>
                  {text.detail ? <Text style={{ fontSize: 12, color: colors.muted, marginTop: 1 }}>{text.detail}</Text> : null}
                </View>
                <View style={{ alignItems: "flex-end", gap: 6 }}>
                  <Text style={{ fontSize: 11, color: colors.muted }}>{timeLabel(n.created_at, now)}</Text>
                  {n.read_at === null ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.limeDark }} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      )) : null}
    </Screen>
  );
}

export default fresh(Notifications);
