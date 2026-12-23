import { describe, expect, it } from "vitest";
import { noticeRoute } from "./notifications";

describe("a customer's notice opens the screen it is about", () => {
  it("uses the target when there is one", () => {
    expect(noticeRoute({ target: "nutrition", message: "Your cook is here" })).toBe("/nutrition");
  });

  it.each([
    ["Your cook changes from Monday.", "/my-plan"],
    ["Your grocery list is ready.", "/groceries"],
    ["Your complaint #12 was answered.", "/help"],
    ["Service is paused from today", "/pause"],
  ])("%s", (message, route) => {
    expect(noticeRoute({ target: null, message })).toBe(route);
  });

  it("stays put when nothing fits", () => {
    expect(noticeRoute({ target: null, message: "Hello" })).toBeNull();
  });
});
