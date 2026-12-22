import { describe, expect, it } from "vitest";
import { areaStatus, pinList, rupeesToPaise, tabOf } from "./settings";

describe("AC-ADX-09 service areas", () => {
  it("labels an area from its status and cooks", () => {
    expect(areaStatus({ status: "open", cooks: 8, capacity: 12 }).label).toBe("Open");
    expect(areaStatus({ status: "open", cooks: 9, capacity: 10 }).label).toBe("Almost full");
    expect(areaStatus({ status: "open", cooks: 7, capacity: 7 }).label).toBe("Full");
    expect(areaStatus({ status: "open", cooks: 0, capacity: 0 }).label).toBe("Open");
    expect(areaStatus({ status: "waitlist", cooks: 7, capacity: 7 }).label).toBe("Full: waitlist");
    expect(areaStatus({ status: "waitlist", cooks: 1, capacity: 7 }).label).toBe("Waitlist");
    expect(areaStatus({ status: "not_launched", cooks: 0, capacity: 0 }).label).toBe("Not launched");
  });
  it("reads pin codes and refuses a wrong one", () => {
    expect(pinList(" 411045, 411069 ")).toEqual(["411045", "411069"]);
    expect(pinList("")).toEqual([]);
    expect(pinList("411045, 41")).toBeNull();
    expect(pinList("011045")).toBeNull();
  });
});

describe("AC-ADX-10 plan prices", () => {
  it("turns rupees into whole paise", () => {
    expect(rupeesToPaise("1,500")).toBe(150000);
    expect(rupeesToPaise("1500.5")).toBe(150050);
    expect(rupeesToPaise("")).toBeNull();
    for (const bad of ["0", "-5", "12.345", "abc", "99999999"]) expect(rupeesToPaise(bad)).toBeUndefined();
  });
});

describe("settings tabs", () => {
  it("shows the main tab for anything unknown", () => {
    expect(tabOf("languages")).toBe("languages");
    expect(tabOf("terms")).toBe("terms");
    expect(tabOf("notifications")).toBe("notifications");
    expect(tabOf("../x")).toBe("areas");
    expect(tabOf(undefined)).toBe("areas");
  });
});
