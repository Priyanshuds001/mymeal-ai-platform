import { describe, expect, it } from "vitest";
import { withCookTold } from "./told";

describe("AC-MSG-01: the cook is mentioned only when there is one", () => {
  it("adds the sentence when a cook is assigned", () => {
    expect(withCookTold("Meal skipped.", true)).toBe("Meal skipped. Your cook has been told.");
    expect(withCookTold("Fasting day removed.", true, "Your cook is told.")).toBe("Fasting day removed. Your cook is told.");
  });
  it("says nothing about a cook when there is none", () => {
    expect(withCookTold("Meal skipped.", false)).toBe("Meal skipped.");
  });
});
