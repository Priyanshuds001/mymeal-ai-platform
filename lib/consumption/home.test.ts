import { describe, expect, it } from "vitest";
import { fastingLine, groceryChip, homeHeadline, ringFraction, slotTime, mealTimeOver, pantryChip } from "./home";

// Spec 009 AC-EAT-15 and spec 006 AC-PLN-12: what the Home board says, drawn only from confirmed meals.
describe("Home headline (AC-EAT-15)", () => {
  it("says nothing is confirmed yet, with no progress, when no meal is confirmed", () => {
    expect(homeHeadline(0)).toEqual({ lead: "Welcome back", before: "Nothing confirmed", count: null, after: "yet today" });
  });
  it("counts one confirmed meal in the singular", () => {
    expect(homeHeadline(1)).toEqual({ lead: "Keep it up!", before: "You've confirmed", count: "1 meal", after: "so far today" });
  });
  it("counts several confirmed meals in the plural", () => {
    expect(homeHeadline(3).count).toBe("3 meals");
  });
});

describe("ring and arc fractions", () => {
  it("is 0 when nothing is confirmed or the goal is unknown, never NaN", () => {
    expect(ringFraction(0, 100)).toBe(0);
    expect(ringFraction(50, 0)).toBe(0);
  });
  it("is the share of the goal, capped at 1", () => {
    expect(ringFraction(50, 200)).toBe(0.25);
    expect(ringFraction(900, 600)).toBe(1);
  });
});

describe("meal times", () => {
  it("uses the design's times for each slot", () => {
    expect(slotTime("breakfast")).toBe("8:00 am");
    expect(slotTime("lunch")).toBe("1:00 pm");
    expect(slotTime("snack")).toBe("4:30 pm");
    expect(slotTime("dinner")).toBe("7:30 pm");
  });
});

describe("Grocery chip", () => {
  it("shows how many items are ready", () => {
    expect(groceryChip([{ state: "ready" }, { state: "to_buy" }, { state: "ready" }])).toBe("2 of 3 ready");
  });
  it("says there is no list yet when it is empty", () => {
    expect(groceryChip([])).toBe("No list yet");
  });
});

describe("Fasting strip", () => {
  it("names each person with their next fast, and nobody who does not fast", () => {
    expect(fastingLine([{ name: "Asha", next: "Mon 21" }, { name: "Rohan", next: "Thu 24" }, { name: "Aarav", next: null }])).toBe("Asha Mon 21, Rohan Thu 24");
  });
  it("is null when nobody fasts, so the strip is not drawn", () => {
    expect(fastingLine([{ name: "Asha", next: null }])).toBeNull();
  });
});

describe("whether a meal's time today has gone by", () => {
  const at = (india: string) => new Date(`2026-12-23T${india}:00+05:30`);
  it("is an hour after the shown time", () => {
    expect(mealTimeOver("lunch", at("14:00"))).toBe(false);
    expect(mealTimeOver("lunch", at("14:01"))).toBe(true);
    expect(mealTimeOver("snack", at("17:24"))).toBe(false);
    expect(mealTimeOver("dinner", at("17:24"))).toBe(false);
    expect(mealTimeOver("breakfast", at("17:24"))).toBe(true);
  });
});

describe("the Pantry chip", () => {
  it("counts what is low or out", () => {
    expect(pantryChip([])).toBe("Not checked yet");
    expect(pantryChip([{ level: "in_stock" }])).toBe("All in stock");
    expect(pantryChip([{ level: "low" }, { level: "finished" }, { level: "almost_gone" }, { level: "in_stock" }])).toBe("3 to buy");
  });
});
