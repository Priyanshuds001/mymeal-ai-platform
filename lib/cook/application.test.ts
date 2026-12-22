import { describe, expect, it } from "vitest";
import { emptyApplication, missingFor, statusSteps, toggle, toggleSlot } from "./application";

describe("AC-COOK-05 every application field is checked and a missing one is named", () => {
  it("names what step 1 is missing", () => {
    expect(missingFor(1, emptyApplication())).toEqual(["your full name", "your home area", "an area you can travel to", "a language", "a cuisine"]);
  });
  it("needs the two identity documents and the background check on step 2", () => {
    const a = { ...emptyApplication(), documents: ["photo_id" as const] };
    expect(missingFor(2, a)).toEqual(["your address proof", "your agreement to a background check"]);
    expect(missingFor(2, { ...a, documents: ["photo_id", "address_proof"], backgroundCheck: true })).toEqual([]);
  });
  it("needs at least one time slot on step 3", () => {
    expect(missingFor(3, emptyApplication())).toEqual(["a time you can work"]);
    expect(missingFor(3, { ...emptyApplication(), slots: ["0-morning"] })).toEqual([]);
  });
  it("adds and removes a choice", () => {
    expect(toggle(["Hindi"], "Marathi")).toEqual(["Hindi", "Marathi"]);
    expect(toggle(["Hindi", "Marathi"], "Hindi")).toEqual(["Marathi"]);
    expect(toggleSlot([], 0, "evening")).toEqual(["0-evening"]);
  });
});

describe("AC-COOK-07 the status is shown as four steps", () => {
  it("marks done, current and waiting", () => {
    expect(statusSteps("submitted").map((s) => s.state)).toEqual(["done", "now", "waiting", "waiting"]);
    expect(statusSteps("background_check").map((s) => s.state)).toEqual(["done", "done", "done", "now"]);
    expect(statusSteps("approved").map((s) => s.state)).toEqual(["done", "done", "done", "done"]);
  });
  it("shows a rejection as stopped after sending", () => {
    expect(statusSteps("rejected").map((s) => s.state)).toEqual(["done", "waiting", "waiting", "waiting"]);
  });
});
