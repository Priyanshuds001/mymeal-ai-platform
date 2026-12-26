import { describe, expect, it } from "vitest";
import { holder } from "./fixtures";
import { feetAndInches, HEIGHTS, openAtCm } from "./height";
import { validateStep1 } from "./steps";

const TODAY = "2026-12-26";

describe("the height dropdown (AC-ONB-42)", () => {
  it("lists every height the form accepts, in cm with feet and inches", () => {
    expect(HEIGHTS).toHaveLength(201);
    const label = (cm: number) => HEIGHTS.find((h) => h.cm === cm)?.label;
    expect([150, 155, 160, 165, 170, 175, 180, 185, 190].map(label)).toEqual([
      "150 cm = 4 ft 11 in", "155 cm = 5 ft 1 in", "160 cm = 5 ft 3 in", "165 cm = 5 ft 5 in", "170 cm = 5 ft 7 in",
      "175 cm = 5 ft 9 in", "180 cm = 5 ft 11 in", "185 cm = 6 ft 1 in", "190 cm = 6 ft 3 in",
    ]);
    for (const h of [HEIGHTS[0], HEIGHTS[200]]) expect(validateStep1(holder({ heightCm: h.cm }), TODAY)).toEqual({ ok: true });
    expect(HEIGHTS.some((h) => h.label.includes(" 12 in"))).toBe(false);
    expect(feetAndInches(182.9)).toBe("6 ft 0 in");
  });

  it("opens at the saved height, else at a usual one for the age", () => {
    expect(openAtCm("162", "34", undefined, TODAY)).toBe(162);
    expect(openAtCm("162.5", undefined, undefined, TODAY)).toBe(163);
    expect(openAtCm("", "34", "", TODAY)).toBe(165);
    expect(openAtCm(undefined, undefined, undefined, TODAY)).toBe(165);
    expect(openAtCm("999", undefined, "14/0", TODAY)).toBe(165);
    expect(openAtCm("", "", "14/03/2019", TODAY)).toBe(117);
    expect(openAtCm("", "0", "", TODAY)).toBe(75);
  });
});
