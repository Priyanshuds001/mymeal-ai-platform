import { describe, expect, it } from "vitest";
import { makePlanWords, planWords, sameWords } from "./error-words";

describe("plain words for a refused plan change (AC-NAT-09)", () => {
  it("explains the 6 pm cut-off and the consent rule", () => {
    expect(planWords("after_cutoff")).toMatch(/6 pm/);
    expect(planWords("no_consent")).toMatch(/Consent/);
  });

  it("gives a safe sentence for a code it does not know, never the code", () => {
    expect(planWords("pg_error_42501")).toBe("Something went wrong. Nothing was changed.");
    expect(planWords("pg_error_42501")).not.toContain("42501");
  });

  it("does not treat object keys such as constructor as codes", () => {
    expect(planWords("constructor")).toBe("Something went wrong. Nothing was changed.");
    expect(planWords("__proto__")).toBe("Something went wrong. Nothing was changed.");
  });

  it("words every way making a plan can fail", () => {
    for (const s of ["needs_input", "already_running", "engine_unavailable", "save_failed"]) expect(makePlanWords(s)).toMatch(/\w/);
    expect(makePlanWords("needs_input")).toMatch(/household/);
    expect(makePlanWords("nonsense")).toBe(makePlanWords("save_failed"));
  });
});

describe("the meal page says a refusal once (AC-NAT-07)", () => {
  const first = planWords("confirm_first");

  it("a tap refused for the reason already on the page is a repeat", () => {
    expect(sameWords(first, { text: first })).toBe(true);
    expect(sameWords(planWords("waiting_for_review"), { text: planWords("waiting_for_review") })).toBe(true);
  });

  it("two different messages are both shown", () => {
    expect(sameWords(first, { text: planWords("save_failed") })).toBe(false);
    expect(sameWords(planWords("waiting_for_review"), { text: "Portion changed." })).toBe(false);
  });

  it("with nothing tapped, or nothing refused, there is no repeat", () => {
    expect(sameWords(first, null)).toBe(false);
    expect(sameWords(null, { text: "Portion changed." })).toBe(false);
    expect(sameWords(null, null)).toBe(false);
  });
});
