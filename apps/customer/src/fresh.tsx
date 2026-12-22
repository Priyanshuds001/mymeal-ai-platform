import type { ComponentType } from "react";
import { useIsFocused, useLocalSearchParams } from "expo-router";

/**
 * The tab navigator keeps every visited screen mounted and reuses it for new params, so without this a screen shows (and saves)
 * what the last visit loaded: one person's form under another person's address. A screen is rebuilt on each visit.
 */
export function fresh(Screen: ComponentType) {
  return function Fresh() {
    const focused = useIsFocused();
    const params = useLocalSearchParams();
    return focused ? <Screen key={JSON.stringify(params)} /> : null;
  };
}
