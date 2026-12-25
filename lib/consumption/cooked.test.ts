import { describe, expect, it } from "vitest";
import { cookedOther } from "./confirm";

describe("the dish that was cooked (AC-EAT-28)", () => {
  it("is not mentioned when the planned dish was made, however it is written", () => {
    expect(cookedOther([{ name: " toor dal with rice " }], "Toor dal with rice")).toBeNull();
  });
  it("names another dish made instead, once", () => {
    expect(cookedOther([{ name: "Lemon rice" }, { name: "lemon rice" }], "Toor dal with rice")).toEqual({ dishes: ["Lemon rice"], instead: true });
  });
  it("names an extra dish made as well as the planned one", () => {
    expect(cookedOther([{ name: "Toor dal with rice" }, { name: "Papad" }], "Toor dal with rice")).toEqual({ dishes: ["Papad"], instead: false });
  });
  it("says nothing when there is no log or it holds no dish names", () => {
    for (const made of [undefined, null, [], "x", [null, {}, { name: 3 }, { name: "  " }]]) expect(cookedOther(made, "Poha")).toBeNull();
  });
});
