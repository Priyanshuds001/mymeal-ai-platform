import { describe, expect, it } from "vitest";
import { cookNoticeRoute } from "./notices";

describe("a cook's notice opens the screen it is about", () => {
  it.each([
    ["Your customer has 4 grocery items ready.", "/ready-items"],
    ["A new home is waiting for your answer.", "/jobs"],
    ["Your leave on 24 December was approved.", "/leave"],
    ["Some meals are on hold. Check your visit before cooking.", "/schedule"],
    ["Something else happened.", "/today"],
  ])("%s", (message, route) => {
    expect(cookNoticeRoute(message)).toBe(route);
  });
});
