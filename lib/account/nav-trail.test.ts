import { describe, expect, it } from "vitest";
import { addVisit, backStep, previousVisit, type Visit } from "./nav-trail";

const go = (...paths: string[]) => paths.reduce<Visit[]>((t, path) => addVisit(t, { path, params: {} }), []);

describe("back goes to the screen the person came from", () => {
  it("returns to Profile after opening Pause from it", () => {
    expect(previousVisit(go("/", "/profile", "/pause"))?.path).toBe("/profile");
  });

  it("does not loop after going back or after a save returns to the screen", () => {
    const trail = go("/", "/profile", "/address", "/profile");
    expect(trail.map((v) => v.path)).toEqual(["/", "/profile"]);
    expect(previousVisit(trail)?.path).toBe("/");
  });

  it("has nowhere to go on the first screen", () => {
    expect(previousVisit(go("/pause"))).toBeNull();
  });

  it("keeps what the earlier screen was opened with", () => {
    const trail = addVisit(addVisit([], { path: "/plan", params: { plan: "p1" } }), { path: "/skip", params: {} });
    expect(previousVisit(trail)).toEqual({ path: "/plan", params: { plan: "p1" } });
  });
});

describe("back from the first screen opened", () => {
  it("does not return to it from the fallback", () => {
    const step = backStep(go("/pantry"), "/groceries");
    expect(step.to.path).toBe("/groceries");
    const after = addVisit(step.trail, step.to);
    expect(backStep(after, "/").to.path).toBe("/");
  });
});
