import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Icon } from "./icons";
import { supabase } from "./supabase";

/** Runs `read` when the screen comes to the front, and every half minute while it stays there. */
export function useFocusRefresh(read: () => void) {
  useFocusEffect(
    useCallback(() => {
      read();
      const timer = setInterval(read, 30_000);
      return () => clearInterval(timer);
    }, [read]),
  );
}

/** The design's yellow bell, with a red dot while a notice from the cook or the team is unread. */
export function Bell({ size = 40 }: { size?: number }) {
  const router = useRouter();
  const [unread, setUnread] = useState(0);
  const read = useCallback(() => {
    void supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null).then((r) => {
      // a failed count leaves the dot as it was
      if (!r.error) setUnread(r.count ?? 0);
    });
  }, []);
  useFocusRefresh(read);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={unread ? `Notifications, ${unread} unread` : "Notifications"} hitSlop={4} onPress={() => router.push("/notifications" as never)}
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: "#FFC21A", alignItems: "center", justifyContent: "center" }}>
      <Icon name="bell" size={20} />
      {unread ? <View style={{ position: "absolute", top: 7, right: 7, width: 10, height: 10, borderRadius: 5, backgroundColor: "#E5392F" }} /> : null}
    </Pressable>
  );
}
