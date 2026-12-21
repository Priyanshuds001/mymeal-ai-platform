import { describe, expect, it } from "vitest";
import { caloriesView, historyView, macrosView, nutrientsView, rangeLabel, scoreBand, scoreDay, shortDay, weekDates, type DayFacts } from "./nutrition";
import type { LogRow } from "./intake";

/** Spec 009 part C: AC-EAT-19 to 23. Only confirmed meals count; a day with nothing confirmed is "not logged", never zero. */
const P = "p1";
const log = (mealId: string, outcome: LogRow["outcome"], kcal: number | null, protein = 0, carbs = 0, fat = 0, at = "2026-12-16T08:00:00Z"): LogRow => ({
  mealId, profileId: P, outcome, source: "verified", kcal, proteinG: kcal === null ? null : protein, carbsG: kcal === null ? null : carbs, fatG: kcal === null ? null : fat, loggedAt: at,
});
const day = (date: string, ...slots: string[]): DayFacts => ({ date, meals: slots.map((s) => ({ mealId: `${date}-${s}`, slot: s, dish: `${s} dish` })) });
const goals = { kcal: 1800, proteinG: 90, carbsG: 225, fatG: 60 }; // 50% carbs, 30% fat, 20% protein of 1,800 kcal

describe("weekDates", () => {
  it("lists the seven days ending on the given day, oldest first", () => {
    expect(weekDates("2026-12-17", 7)).toEqual(["2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"]);
  });
  it("crosses a month and a year", () => {
    expect(weekDates("2027-01-02", 4)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  });
});

describe("date words", () => {
  it("says a range the way the design does", () => {
    expect(rangeLabel(weekDates("2026-12-17", 7))).toBe("11 to 17 December");
    expect(rangeLabel(weekDates("2026-12-03", 7))).toBe("27 November to 3 December");
  });
  it("says a single day as 'Wed 16 Dec'", () => {
    expect(shortDay("2026-12-16")).toBe("Wed 16 Dec");
    expect(shortDay("2027-01-01")).toBe("Fri 1 Jan");
  });
});

describe("calories tab (AC-EAT-19, 20)", () => {
  const days = [day("2026-12-14", "breakfast", "lunch"), day("2026-12-15", "breakfast", "lunch"), day("2026-12-16", "breakfast", "lunch")];
  const logs = [
    log("2026-12-14-breakfast", "full", 400), log("2026-12-14-lunch", "full", 1380), // 1780: within 5% of 1800
    log("2026-12-15-breakfast", "full", 380), // 380: logged but far from goal
    // 12-16: nothing confirmed
  ];
  const v = caloriesView(days, logs, P, goals.kcal);
  it("shows a day with nothing confirmed as not logged, not zero", () => {
    expect(v.days.map((d) => d.kcal)).toEqual([1780, 380, null]);
    expect(v.days[2].notLogged).toBe(true);
  });
  it("averages only the logged days, and counts days on target among logged days", () => {
    expect(v.average).toBe(1080);
    expect(v.daysOnTarget).toEqual({ onTarget: 1, logged: 2, text: "1 of 2" });
  });
  it("calls a day on target only inside the 5% band", () => {
    expect(v.days[0].onTarget).toBe(true);
    expect(v.days[1].onTarget).toBe(false);
    const edge = caloriesView([day("d", "lunch")], [log("d-lunch", "full", 1890)], P, 1800);
    expect(edge.days[0].onTarget).toBe(true);
    const over = caloriesView([day("d", "lunch")], [log("d-lunch", "full", 1891)], P, 1800);
    expect(over.days[0].onTarget).toBe(false);
  });
  it("averages by meal from confirmed meals only", () => {
    expect(v.byMeal).toEqual([{ slot: "breakfast", kcal: 390 }, { slot: "lunch", kcal: 1380 }]);
  });
  it("does not count skipped or unconfirmed meals as eaten", () => {
    const x = caloriesView([day("d", "breakfast", "lunch")], [log("d-breakfast", "skipped", 0), log("d-lunch", "unconfirmed", null)], P, 1800);
    expect(x.days[0].kcal).toBe(0); // the person confirmed they skipped: that is a logged day with nothing eaten
    expect(x.byMeal).toEqual([]);
  });
  it("uses the newest answer for a meal", () => {
    const x = caloriesView([day("d", "lunch")], [log("d-lunch", "full", 500, 0, 0, 0, "2026-12-16T08:00:00Z"), log("d-lunch", "partial", 250, 0, 0, 0, "2026-12-16T09:00:00Z")], P, 1800);
    expect(x.days[0].kcal).toBe(250);
  });
  it("has no average and no days on target when nothing at all was confirmed", () => {
    const x = caloriesView([day("d", "lunch")], [], P, 1800);
    expect(x.average).toBeNull();
    expect(x.daysOnTarget.text).toBe("None yet");
  });
});

describe("macros tab (AC-EAT-19)", () => {
  const days = [day("a", "lunch"), day("b", "lunch")];
  const logs = [log("a-lunch", "full", 1800, 90, 225, 50), log("b-lunch", "full", 1800, 110, 225, 50)];
  const v = macrosView(days, logs, P, goals);
  it("averages grams over logged days and gives each as a share of calories against the goal share", () => {
    const protein = v.rows.find((r) => r.key === "protein")!;
    expect(protein.averageG).toBe(100);
    expect(protein.goalPct).toBe(20);
    expect(protein.averagePct).toBe(Math.round((100 * 4) / (225 * 4 + 100 * 4 + 50 * 9) * 100));
    expect(v.rows.map((r) => r.key)).toEqual(["carbs", "fat", "protein"]);
  });
  it("says how far protein is from the goal in plain words", () => {
    const low = macrosView([day("a", "lunch")], [log("a-lunch", "full", 1800, 50, 260, 56)], P, goals);
    expect(low.note).toMatch(/^Protein is \d+% under your goal$/);
    const even = macrosView([day("a", "lunch")], [log("a-lunch", "full", 1800, 90, 225, 60)], P, goals);
    expect(even.note).toBeNull();
  });
  it("shows nothing but 'not logged' when no day is logged", () => {
    const x = macrosView([day("a", "lunch")], [], P, goals);
    expect(x.rows.every((r) => r.averageG === null)).toBe(true);
    expect(x.note).toBeNull();
  });
});

describe("nutrients tab (AC-EAT-21)", () => {
  it("says not available yet for every nutrient the verified table does not hold, and never invents a figure", () => {
    const n = nutrientsView();
    expect(n.map((r) => r.name)).toEqual(["Fibre", "Sodium", "Calcium", "Iron", "Vitamin C"]);
    for (const r of n) {
      expect(r.status).toBe("not_available");
      expect(r.text).toBe("not available yet");
    }
  });
});

describe("day score (AC-EAT-22)", () => {
  it("is nothing before any meal is confirmed", () => {
    expect(scoreDay(day("d", "lunch"), [], P, goals)).toBeNull();
  });
  it("leaves out the components with no data and scales to the points that can be scored", () => {
    const d = day("d", "breakfast", "lunch", "snack", "dinner");
    const logs = [log("d-breakfast", "full", 450, 25, 56, 12), log("d-lunch", "full", 650, 35, 80, 18), log("d-snack", "full", 200, 10, 25, 6), log("d-dinner", "full", 500, 30, 64, 14)];
    const s = scoreDay(d, logs, P, goals)!;
    expect(s.possible).toBe(65);
    expect(s.leftOut.map((c) => c.name)).toEqual(["Fibre and key nutrients", "Sodium under limit"]);
    expect(s.total).toBeGreaterThan(0);
    expect(s.total).toBeLessThanOrEqual(100);
    expect(s.parts.map((p) => p.name)).toEqual(["Calories near goal", "Protein", "Macro balance", "Meals confirmed"]);
    expect(s.parts.find((p) => p.name === "Meals confirmed")).toMatchObject({ points: 10, max: 10 });
  });
  it("gives full points for a day that hits every target", () => {
    const d = day("d", "breakfast", "lunch");
    const s = scoreDay(d, [log("d-breakfast", "full", 700, 40, 90, 24), log("d-lunch", "full", 1100, 50, 135, 36)], P, goals)!;
    expect(s.total).toBe(100);
    expect(s.band).toBe("Excellent");
  });
  it("scores confirmed meals out of all meals, so a missed confirmation costs points", () => {
    const d = day("d", "breakfast", "lunch", "snack", "dinner");
    const s = scoreDay(d, [log("d-breakfast", "full", 1800, 90, 225, 60)], P, goals)!;
    expect(s.parts.find((p) => p.name === "Meals confirmed")!.points).toBe(2.5);
  });
  it("bands the score", () => {
    expect(scoreBand(95)).toBe("Excellent");
    expect(scoreBand(90)).toBe("Excellent");
    expect(scoreBand(89)).toBe("Very good");
    expect(scoreBand(75)).toBe("Very good");
    expect(scoreBand(74)).toBe("Good");
    expect(scoreBand(60)).toBe("Good");
    expect(scoreBand(59)).toBe("Needs attention");
  });
});

describe("meal history (AC-EAT-23)", () => {
  const days = [day("2026-12-16", "breakfast", "lunch", "snack", "dinner"), day("2026-12-15", "breakfast", "lunch")];
  const logs = [
    log("2026-12-16-breakfast", "full", 380), log("2026-12-16-lunch", "full", 590), log("2026-12-16-snack", "partial", 125), log("2026-12-16-dinner", "unconfirmed", null),
    log("2026-12-15-breakfast", "full", 400), log("2026-12-15-lunch", "skipped", 0),
  ];
  const h = historyView(days, logs, P);
  it("lists each meal as Eaten, Partly eaten, Skipped or Not logged", () => {
    expect(h.days[0].meals.map((m) => m.word)).toEqual(["Eaten", "Eaten", "Partly eaten", "Not logged"]);
    expect(h.days[1].meals.map((m) => m.word)).toEqual(["Eaten", "Skipped"]);
  });
  it("says how many meals were confirmed and how many were not logged", () => {
    expect(h.days[0].confirmedText).toBe("3 of 4 · 1 not logged");
    expect(h.days[1].confirmedText).toBe("2 of 2 confirmed");
  });
  it("gives the day's confirmed calories, and none for a day with nothing confirmed", () => {
    expect(h.days[0].kcal).toBe(1095);
    expect(historyView([day("d", "lunch")], [], P).days[0].kcal).toBeNull();
  });
  it("summarises the range", () => {
    expect(h.summary.confirmedText).toBe("5 of 6 meals confirmed");
    expect(h.summary.averageKcal).toBe(Math.round((1095 + 400) / 2));
  });
  it("never counts a meal nobody confirmed", () => {
    expect(h.footnote).toBe("Meals you did not confirm show as not logged and are not counted.");
  });
  it("keeps the dish name only when there is one", () => {
    const x = historyView([{ date: "d", meals: [{ mealId: "m", slot: "lunch", dish: null }] }], [], P);
    expect(x.days[0].meals[0].dish).toBeNull();
  });
});
