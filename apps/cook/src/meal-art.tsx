import { useEffect, useRef } from "react";
import { Animated, Easing, Platform, View } from "react-native";
import Svg, { Circle, Ellipse, Path, Rect } from "react-native-svg";
import { colors } from "./theme";

/** A drawn picture of the kind of dish, with a little steam over hot food. Drawn here, so nothing is downloaded. */
export type Kind = "plate" | "bowl" | "glass" | "bread" | "salad";

export function kindOf(dish = ""): Kind {
  const d = dish.toLowerCase();
  if (/shake|milk|lassi|juice|smoothie|buttermilk|tea/.test(d)) return "glass";
  if (/salad|fruit|sprout|kachumber/.test(d)) return "salad";
  if (/roti|paratha|chilla|dosa|thepla|poli|bhakri/.test(d)) return "bread";
  if (/khichdi|dal|rice|curd|soup|upma|poha|porridge|chole|rajma/.test(d)) return "bowl";
  return "plate";
}

const HOT: Kind[] = ["plate", "bowl", "bread"];

function Food({ kind }: { kind: Kind }) {
  if (kind === "glass") {
    return (<>
      <Path d="M15 12h18l-3 28a3 3 0 0 1-3 2.6h-6A3 3 0 0 1 18 40Z" fill="#EAF6FF" stroke="#B9C7D9" strokeWidth="1.5" />
      <Path d="M16.6 21h14.8l-2 18.6a2 2 0 0 1-2 1.8h-6.8a2 2 0 0 1-2-1.8Z" fill="#F4C96B" />
      <Rect x="27" y="5" width="2.6" height="18" rx="1.3" fill="#E5392F" transform="rotate(12 28 14)" />
    </>);
  }
  if (kind === "salad") {
    return (<>
      <Path d="M6 24h36c0 10-8 17-18 17S6 34 6 24Z" fill="#8A90A6" />
      <Circle cx="15" cy="22" r="6" fill="#5FA21A" /><Circle cx="25" cy="19" r="7" fill="#7BC043" /><Circle cx="34" cy="22" r="6" fill="#E5392F" />
      <Circle cx="21" cy="24" r="4" fill="#F5A623" /><Circle cx="30" cy="24" r="4" fill="#E8F3C8" />
    </>);
  }
  if (kind === "bowl") {
    return (<>
      <Ellipse cx="24" cy="25" rx="18" ry="7" fill="#F0A24A" />
      <Circle cx="18" cy="23" r="2" fill="#5FA21A" /><Circle cx="29" cy="24" r="2" fill="#E5392F" /><Circle cx="24" cy="22" r="1.6" fill="#FFF4DC" />
      <Path d="M6 25c0 10 8 17 18 17s18-7 18-17c-4 4-11 6-18 6S10 29 6 25Z" fill="#1C2036" />
    </>);
  }
  if (kind === "bread") {
    return (<>
      <Ellipse cx="24" cy="34" rx="20" ry="7" fill="#D9DCE6" />
      <Ellipse cx="24" cy="31" rx="15" ry="6" fill="#D9A65A" /><Ellipse cx="24" cy="27" rx="15" ry="6" fill="#E8C98E" />
      <Ellipse cx="24" cy="23" rx="15" ry="6" fill="#F2DBA6" />
      <Circle cx="19" cy="22" r="1.6" fill="#B9792F" /><Circle cx="28" cy="24" r="2" fill="#B9792F" /><Circle cx="25" cy="20" r="1.2" fill="#B9792F" />
    </>);
  }
  return (<>
    <Circle cx="24" cy="26" r="20" fill="#fff" stroke={colors.border} strokeWidth="1.5" />
    <Circle cx="19" cy="29" r="10" fill="#F0A24A" /><Circle cx="30" cy="19" r="7" fill="#E8C98E" /><Circle cx="31" cy="33" r="5" fill="#5FA21A" />
  </>);
}

export function MealArt({ size = 48, dish }: { size?: number; dish?: string }) {
  const kind = kindOf(dish);
  const rise = useRef(new Animated.Value(0)).current;
  const hot = HOT.includes(kind) && size >= 44;
  useEffect(() => {
    if (!hot) return;
    const loop = Animated.loop(Animated.timing(rise, { toValue: 1, duration: 2200, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== "web" }));
    loop.start();
    return () => loop.stop();
  }, [hot, rise]);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 48 48"><Food kind={kind} /></Svg>
      {hot ? (
        <Animated.View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0,
          opacity: rise.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 0.8, 0] }),
          transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [size * 0.08, -size * 0.14] }) }] }}>
          <Svg width={size} height={size} viewBox="0 0 48 48">
            <Path d="M19 15c-3-3 3-5 0-9M28 15c-3-3 3-5 0-9" stroke="#9AA0B5" strokeWidth="2" strokeLinecap="round" fill="none" />
          </Svg>
        </Animated.View>
      ) : null}
    </View>
  );
}
