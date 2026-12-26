import type { ReactNode } from "react";
import { Modal, Pressable, View } from "react-native";
import { Icon } from "./icons";
import { colors } from "./theme";
import { Text } from "./ui";

/** A panel that slides over the bottom of the screen, for picking one thing. Tapping outside it, ✕ or the phone's back button closes it. */
export function Sheet({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Close ${title}`} onPress={onClose} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(15,17,32,0.45)" }} />
        <View style={{ height: "65%", width: "100%", maxWidth: 560, alignSelf: "center", backgroundColor: colors.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 10, overflow: "hidden" }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 20, paddingRight: 12, paddingBottom: 6 }}>
            <Text accessibilityRole="header" style={{ fontSize: 18, fontWeight: "800", color: colors.text }}>{title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><Icon name="close" size={20} /></Pressable>
          </View>
          {children}
        </View>
      </View>
    </Modal>
  );
}
