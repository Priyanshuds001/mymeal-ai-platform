import { describe, expect, it } from "vitest";
import { validatePin } from "./pin";

describe("cook PIN rules (AC-AUTH-12)", () => {
  it.each(["4821", "1357", "1221", "2580", "9081"])("accepts %s", (pin) => {
    expect(validatePin(pin)).toEqual({ ok: true });
  });

  it.each(["", "123", "12345", "12a4", "١٢٣٤", " 482", "48 1"])("rejects %j as the wrong format", (pin) => {
    expect(validatePin(pin)).toEqual({ ok: false, reason: "format" });
  });

  it.each(["0000", "7777", "1234", "4321", "2345", "9876", "0123", "3210"])("rejects the obvious PIN %s", (pin) => {
    expect(validatePin(pin)).toEqual({ ok: false, reason: "obvious" });
  });
});
