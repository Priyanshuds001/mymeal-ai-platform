import { Pressable, View } from "react-native";
import type { ComponentProps } from "react";
import type { Tabs } from "expo-router";
import { Icon, type IconName } from "./icons";
import { colors } from "./theme";

/**
 * The design's bottom bar (boards "My plan", "Home", "Today's meals"): a floating white pill, 68 high, five tabs with a green round
 * button in the middle. Inactive icons are #8F94AB at 1.8 stroke; the open tab is dark at 2.2 with a dot under it. Screens that are not
 * one of the five (Household, Pause, a person, a meal) have no bar, as in the design.
 */
type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const TABS: { route: string; icon: IconName; label: string; centre?: boolean }[] = [
  { route: "index", icon: "home", label: "Home" },
  { route: "today", icon: "plan", label: "Today's meals" },
  { route: "assistant", icon: "sparkle", label: "AI assistant", centre: true },
  { route: "nutrition", icon: "bars", label: "Nutrition" },
  { route: "my-plan", icon: "leaf", label: "My plan" },
];

export function TabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  const current = state.routes[state.index]?.name;
  // The second tab is Today's meals (board 02). The Weekly plan is opened from its calendar button and keeps that tab lit.
  const open = current === "plan" ? "today" : current;
  if (!TABS.some((t) => t.route === open)) return null;
  return (
    <View style={{ paddingHorizontal: 14, paddingBottom: Math.max(14, insets.bottom), paddingTop: 6, backgroundColor: colors.page }}>
      <View accessibilityRole="tablist" style={{ height: 68, borderRadius: 34, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, flexDirection: "row", alignItems: "center", justifyContent: "space-around" }}>
        {TABS.map((t) => {
          const on = open === t.route;
          const target = state.routes.find((r) => r.name === t.route);
          if (!target) return null;
          const go = () => navigateToTab(target.key);
          if (t.centre) {
            return (
              <Pressable key={t.route} accessibilityRole="tab" accessibilityLabel={t.label} accessibilityState={{ selected: on }} onPress={go}
                style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.limeDark, alignItems: "center", justifyContent: "center" }}>
                <Icon name={t.icon} color="#fff" fill="#fff" stroke={0} size={24} />
              </Pressable>
            );
          }
          return (
            <Pressable key={t.route} accessibilityRole="tab" accessibilityLabel={t.label} accessibilityState={{ selected: on }} onPress={go}
              style={{ width: 48, height: 52, alignItems: "center", justifyContent: "center", gap: 4 }}>
              <Icon name={t.icon} color={on ? colors.text : "#8F94AB"} stroke={on ? 2.2 : 1.8} size={24} />
              <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: on ? colors.text : "transparent" }} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
