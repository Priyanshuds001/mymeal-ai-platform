import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mapDbError } from "./db-errors";

describe("database refusals become error codes (AC-PLN-37)", () => {
  const cases: [string, string][] = [
    ["after the cut-off for this meal", "after_cutoff"],
    ["already skipped", "already_skipped"],
    ["this plan is closed", "plan_closed"],
    ["this plan is waiting for a review", "waiting_for_review"],
    ["this plan has started; contact support to change it", "plan_started"],
    ["another confirmed plan covers some of these days", "weeks_overlap"],
    ["meal not found", "no_such_meal"],
    ["plan not found", "no_such_plan"],
    ["not your plan", "no_such_plan"],
    ["not your household", "no_such_plan"],
    ["someone eating this meal has not given consent to use health data", "no_consent"],
    ["nobody is assigned to this meal", "no_consent"],
    ["offer not found", "no_such_option"],
    ["this offer has expired", "no_such_option"],
    ["this offer was already used", "no_such_option"],
    ["health information changed after this option was checked; ask for new options", "health_changed"],
    ["health information changed after a meal was checked", "health_changed"],
    ["a pause cannot start in the past", "start_in_past"],
    ["the end date is before the start date", "end_before_start"],
    ["a pause is at most 30 days", "too_long"],
    ["this overlaps another pause", "overlaps"],
    ["pause not found", "no_such_pause"],
    ["not your pause", "no_such_pause"],
    ["there are no meals to confirm", "cannot_confirm"],
    ["a meal has not passed the safety checks", "cannot_confirm"],
    ["the plan has an open safety flag", "cannot_confirm"],
    ["someone in this plan has not given consent to use health data", "no_consent"],
    ["a plan that rejected cannot be confirmed", "cannot_confirm"],
    ["a medically flagged plan needs a current dietitian approval before it can be confirmed", "cannot_confirm"],
  ];
  it.each(cases)("%s -> %s", (text, code) => {
    expect(mapDbError(new Error(text))).toBe(code);
    expect(mapDbError({ message: text })).toBe(code);
  });

  it("an unknown message becomes save_failed", () => {
    expect(mapDbError(new Error("deadlock detected"))).toBe("save_failed");
    expect(mapDbError(undefined)).toBe("save_failed");
    expect(mapDbError("weird")).toBe("save_failed");
  });

  it("never lets a raw database message through as a code", () => {
    expect(mapDbError(new Error("relation mymeal.meals does not exist"))).toBe("save_failed");
  });

  it("every refusal the plan functions can raise is in the table", () => {
    const sql = ["0010_plan_review.sql", "0012_plan_review_hardening.sql"].map((f) => readFileSync(`db/migrations/${f}`, "utf8")).join("\n");
    const texts = [...sql.matchAll(/raise exception '([^'%]+)'/g)].map((m) => m[1]);
    const internal = ["meals are changed through the plan review functions", "only the status of a meal can be changed directly", "a skipped meal cannot be moved, and a meal is skipped only by its household"];
    const missing = texts.filter((t) => !internal.includes(t) && mapDbError(new Error(t)) === "save_failed");
    expect(missing).toEqual([]);
  });
});
