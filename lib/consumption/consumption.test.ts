import { describe, expect, it } from "vitest";
import { CHANGE_WINDOW_HOURS, canConfirmMeal, eatenFigures, PARTIAL_SHARES } from "./confirm";
import { dayIntake, remainingLine, type LogRow } from "./intake";
import { mentionsAllergy, validateRating } from "./rating";

const planned = { kcal: 400, proteinG: 20, carbsG: 50, fatG: 10 };
const served = "2026-12-22T07:00:00Z";
const at = (iso: string) => new Date(iso);

describe("eatenFigures", () => {
  // AC-EAT-04: Partly is the planned portion times the share; Ate it is all; Skipped adds nothing
  it("AC-EAT-04 scales the planned portion by the outcome", () => {
    expect(eatenFigures(planned, "full")).toEqual(planned);
    expect(eatenFigures(planned, "partial", "half")).toEqual({ kcal: 200, proteinG: 10, carbsG: 25, fatG: 5 });
    expect(eatenFigures(planned, "partial", "most")).toEqual({ kcal: 300, proteinG: 15, carbsG: 37.5, fatG: 7.5 });
    expect(eatenFigures(planned, "skipped")).toEqual({ kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });
  });
  // AC-EAT-03, AC-EAT-08: an unconfirmed meal has no figures at all
  it("AC-EAT-08 gives an unconfirmed meal no figures", () => {
    expect(eatenFigures(planned, "unconfirmed")).toBeNull();
  });
  it("AC-EAT-04 refuses Partly without a share", () => {
    expect(() => eatenFigures(planned, "partial")).toThrow();
    expect(PARTIAL_SHARES).toEqual({ half: 0.5, most: 0.75 });
  });
});

describe("canConfirmMeal", () => {
  // AC-EAT-01: only after the cook has served it
  it("AC-EAT-01 refuses a meal that has not been served and says why", () => {
    for (const s of ["scheduled", "cook_accepted", "preparing", "prepared"]) {
      const r = canConfirmMeal(s, null, at("2026-12-22T08:00:00Z"));
      expect(r).toEqual({ ok: false, reason: "Your cook has not served this meal yet" });
    }
  });
  it("AC-EAT-01 allows a served meal", () => {
    expect(canConfirmMeal("served", served, at("2026-12-22T08:00:00Z"))).toEqual({ ok: true });
  });
  // AC-EAT-06: changeable for 48 hours after serving, then final
  it("AC-EAT-06 allows a change inside 48 hours and refuses after", () => {
    expect(CHANGE_WINDOW_HOURS).toBe(48);
    expect(canConfirmMeal("confirmed_eaten", served, at("2026-12-24T06:59:00Z")).ok).toBe(true);
    const late = canConfirmMeal("confirmed_eaten", served, at("2026-12-24T07:01:00Z"));
    expect(late).toEqual({ ok: false, reason: "This can no longer be changed here. Ask support if it is wrong." });
  });
  it("AC-EAT-01 refuses a served meal with no served time", () => {
    expect(canConfirmMeal("served", null, at("2026-12-22T08:00:00Z")).ok).toBe(false);
  });
});

const row = (meal: string, who: string, outcome: LogRow["outcome"], kcal: number | null, when: string, extra: Partial<LogRow> = {}): LogRow => ({
  mealId: meal, profileId: who, outcome, source: "verified", kcal, proteinG: kcal === null ? null : kcal / 20, carbsG: kcal === null ? null : kcal / 8, fatG: kcal === null ? null : kcal / 40, loggedAt: when, ...extra,
});

describe("dayIntake", () => {
  // AC-EAT-13: only full and partial count; one confirmed meal and three unconfirmed shows only the one
  it("AC-EAT-13 counts only confirmed meals", () => {
    const logs = [
      row("m1", "p", "full", 400, "2026-12-22T08:00:00Z"),
      row("m2", "p", "unconfirmed", null, "2026-12-22T09:00:00Z"),
      row("m3", "p", "skipped", 0, "2026-12-22T10:00:00Z"),
    ];
    const d = dayIntake(logs, "p", ["m1", "m2", "m3", "m4"]);
    expect(d.kcal).toBe(400);
    expect(d.confirmed).toBe(2); // Ate it and Skipped are both answers; only the first adds calories
    expect(d.mealCount).toBe(4);
    expect(d.nothingConfirmed).toBe(false);
  });
  // AC-EAT-06: the newest row for a meal and person is the one that counts
  it("AC-EAT-06 uses the newest row per meal and person", () => {
    const logs = [row("m1", "p", "full", 400, "2026-12-22T08:00:00Z"), row("m1", "p", "partial", 200, "2026-12-22T09:00:00Z")];
    expect(dayIntake(logs, "p", ["m1"]).kcal).toBe(200);
    const flipped = [logs[1], logs[0]];
    expect(dayIntake(flipped, "p", ["m1"]).kcal).toBe(200);
  });
  // AC-EAT-15: nothing confirmed is stated, not drawn as zero progress
  it("AC-EAT-15 reports nothing confirmed", () => {
    const d = dayIntake([], "p", ["m1", "m2"]);
    expect(d.nothingConfirmed).toBe(true);
    expect(d.kcal).toBe(0);
  });
  // another person's rows are never added in
  it("AC-EAT-13 ignores other people's rows and meals outside the day", () => {
    const logs = [row("m1", "q", "full", 500, "2026-12-22T08:00:00Z"), row("mX", "p", "full", 300, "2026-12-22T08:00:00Z")];
    expect(dayIntake(logs, "p", ["m1"]).kcal).toBe(0);
  });
  // AC-EAT-16: estimated figures never join the verified total
  it("AC-EAT-16 keeps estimated figures in their own column", () => {
    const logs = [row("m1", "p", "full", 400, "2026-12-22T08:00:00Z"), row("m2", "p", "full", 150, "2026-12-22T09:00:00Z", { source: "estimated" })];
    const d = dayIntake(logs, "p", ["m1", "m2"]);
    expect(d.kcal).toBe(400);
    expect(d.estimatedKcal).toBe(150);
    expect(d.hasEstimates).toBe(true);
  });
});

describe("remainingLine", () => {
  // AC-EAT-14: Goal - Confirmed = Remaining, never negative
  it("AC-EAT-14 shows remaining and never a negative number", () => {
    expect(remainingLine(1800, 600)).toEqual({ remaining: 1200, text: "1,200 kcal remaining", over: false });
    expect(remainingLine(1800, 1800)).toEqual({ remaining: 0, text: "0 kcal remaining", over: false });
    expect(remainingLine(1800, 1950)).toEqual({ remaining: 0, text: "Over by 150 kcal", over: true });
  });
});

describe("rating", () => {
  const ok = { taste: 4, quantity: "just_right", tags: ["on_time"], comment: "Lovely dal" };
  // AC-EAT-09: stars 1 to 5, quantity from the list, tags from the list
  it("AC-EAT-09 accepts a valid rating", () => {
    expect(validateRating(ok)).toEqual({ ok: true, rating: { taste: 4, quantity: "just_right", tags: ["on_time"], comment: "Lovely dal", cookStars: null } });
  });
  it("AC-EAT-09 refuses a missing or out-of-range taste", () => {
    expect(validateRating({ ...ok, taste: 0 }).ok).toBe(false);
    expect(validateRating({ ...ok, taste: 6 }).ok).toBe(false);
    expect(validateRating({ ...ok, taste: 3.5 }).ok).toBe(false);
  });
  it("AC-EAT-09 refuses an unknown quantity or tag", () => {
    expect(validateRating({ ...ok, quantity: "huge" }).ok).toBe(false);
    expect(validateRating({ ...ok, tags: ["rude"] }).ok).toBe(false);
  });
  // AC-EAT-12: plain text, at most 500 characters
  it("AC-EAT-12 trims the comment and refuses over 500 characters", () => {
    const r = validateRating({ ...ok, comment: "  nice  " });
    expect(r.ok && r.rating.comment).toBe("nice");
    expect(validateRating({ ...ok, comment: "x".repeat(501) }).ok).toBe(false);
    expect(validateRating({ ...ok, comment: "" }).ok).toBe(true);
  });
});

describe("mentionsAllergy", () => {
  // AC-EAT-11: a listed allergen or a reaction word makes the comment an allergy report
  it("AC-EAT-11 flags a comment that names an allergen or a reaction", () => {
    expect(mentionsAllergy("there was peanut in it")).toBe(true);
    expect(mentionsAllergy("my son got a rash after")).toBe(true);
    expect(mentionsAllergy("felt ill")).toBe(true);
    expect(mentionsAllergy("Vomited later")).toBe(true);
  });
  it("AC-EAT-11 does not flag an ordinary comment or part of a longer word", () => {
    expect(mentionsAllergy("Tasty and on time")).toBe(false);
    expect(mentionsAllergy("brilliant dal")).toBe(false);
    expect(mentionsAllergy("a skillful cook")).toBe(false);
  });
});
