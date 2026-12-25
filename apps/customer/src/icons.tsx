import Svg, { Circle, Path, Rect } from "react-native-svg";

/**
 * The line icons the design file draws (24 px grid, 2 px round stroke): tab bar, header, notification rows and the "what is in your plan" list.
 * One component, so every screen uses the same stroke and sizes. Drawn with react-native-svg, which Expo Go includes.
 */
type Shape = { p: string } | { c: [number, number, number] } | { r: [number, number, number, number, number] };

const SHAPES = {
  home: [{ p: "M3 9.5L12 3l9 6.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" }, { p: "M9 21V12h6v9" }],
  plan: [{ p: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" }, { p: "M14 2v6h6" }, { p: "M8 13h8" }, { p: "M8 17h8" }],
  sparkle: [{ p: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" }],
  bars: [{ p: "M12 20V10" }, { p: "M18 20V4" }, { p: "M6 20v-4" }],
  leaf: [{ p: "M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z" }, { p: "M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" }],
  user: [{ p: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" }, { c: [12, 7, 4] }],
  bell: [{ p: "M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" }, { p: "M13.73 21a2 2 0 0 1-3.46 0" }],
  back: [{ p: "M15 18l-6-6 6-6" }],
  next: [{ p: "M9 18l6-6-6-6" }],
  plus: [{ p: "M12 5v14" }, { p: "M5 12h14" }],
  close: [{ p: "M18 6L6 18" }, { p: "M6 6l12 12" }],
  moon: [{ p: "M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" }],
  star: [{ p: "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z" }],
  bag: [{ p: "M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" }, { p: "M3 6h18" }, { p: "M16 10a4 4 0 0 1-8 0" }],
  users: [{ p: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" }, { c: [9, 7, 4] }, { p: "M23 21v-2a4 4 0 0 0-3-3.87" }, { p: "M16 3.13a4 4 0 0 1 0 7.75" }],
  calendar: [{ r: [3, 4, 18, 18, 2] }, { p: "M16 2v4" }, { p: "M8 2v4" }, { p: "M3 10h18" }],
  card: [{ r: [1, 4, 22, 16, 2] }, { p: "M1 10h22" }],
  shield: [{ p: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" }],
  pause: [{ p: "M9 5v14" }, { p: "M15 5v14" }],
  edit: [{ p: "M12 20h9" }, { p: "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" }],
  clock: [{ c: [12, 12, 10] }, { p: "M12 6v6l4 2" }],
  check: [{ p: "M20 6L9 17l-5-5" }],
  search: [{ c: [11, 11, 8] }, { p: "M21 21l-4.35-4.35" }],
  alert: [{ p: "M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" }, { p: "M12 9v4" }, { p: "M12 17h.01" }],
  download: [{ p: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }, { p: "M7 10l5 5 5-5" }, { p: "M12 15V3" }],
  trash: [{ p: "M3 6h18" }, { p: "M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" }, { p: "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" }],
  phone: [{ r: [7, 2, 10, 20, 2] }, { p: "M12 18h.01" }],
} satisfies Record<string, Shape[]>;

export type IconName = keyof typeof SHAPES;

export function Icon({ name, size = 22, color = "#12142A", stroke = 2, fill = "none" }: { name: IconName; size?: number; color?: string; stroke?: number; fill?: string }) {
  const shapes: Shape[] = SHAPES[name];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {shapes.map((s, i) =>
        "p" in s ? <Path key={i} d={s.p} /> : "c" in s ? <Circle key={i} cx={s.c[0]} cy={s.c[1]} r={s.c[2]} /> : <Rect key={i} x={s.r[0]} y={s.r[1]} width={s.r[2]} height={s.r[3]} rx={s.r[4]} />,
      )}
    </Svg>
  );
}
