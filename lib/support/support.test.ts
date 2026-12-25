import { describe, expect, it } from "vitest";
import { CATEGORIES, DELETE_WAIT_DAYS, HELP_TOPICS, PRIVACY_CHOICES, deleteDateLine, mealForTicket, normalizeCategory, searchTopics, ticketNumber, validateComplaint } from "./support";

describe("AC-ACC-20 the complaint categories and the form", () => {
  it("offers the six categories of the design, in order", () => {
    expect(CATEGORIES.map((c) => c.label)).toEqual(["Late meal", "Quality", "Portion", "Hygiene", "Allergy", "Other"]);
  });
  it("accepts a clear complaint and trims it", () => {
    expect(validateComplaint({ category: "late_meal", meal: " Lunch today ", detail: "  Lunch came an hour late  " })).toEqual({ ok: true, value: { category: "late_meal", meal: "Lunch today", detail: "Lunch came an hour late" } });
  });
  it("asks for a category, then for 10 to 1000 characters", () => {
    expect(validateComplaint({ category: null, meal: "", detail: "Lunch came an hour late" })).toEqual({ ok: false, field: "category", message: "Choose what it is about" });
    expect(validateComplaint({ category: "other", meal: "", detail: "late" })).toMatchObject({ ok: false, field: "detail" });
    expect(validateComplaint({ category: "other", meal: "", detail: "x".repeat(1001) })).toMatchObject({ ok: false, field: "detail" });
  });
  it("refuses a category that is not in the list", () => {
    expect(validateComplaint({ category: "refund", meal: "", detail: "A long enough sentence" })).toMatchObject({ ok: false, field: "category" });
  });
  it("keeps the meal optional but short", () => {
    expect(validateComplaint({ category: "other", meal: "", detail: "A long enough sentence" })).toMatchObject({ ok: true });
    expect(validateComplaint({ category: "other", meal: "m".repeat(81), detail: "A long enough sentence" })).toMatchObject({ ok: false, field: "meal" });
  });
});

describe("AC-ACC-19 tickets and the help list", () => {
  it("writes a ticket number the way the design does", () => {
    expect(ticketNumber(514)).toBe("#C-514");
  });
  it("lists the four topics of the design and each opens a complaint of the matching category", () => {
    expect(HELP_TOPICS.map((t) => t.title)).toEqual(["Late or missed meal", "Quality or portion", "Billing", "Allergy concern"]);
    expect(HELP_TOPICS.map((t) => t.category)).toEqual(["late_meal", "quality", "billing", "allergy"]);
  });
  it("searches the topics, ignoring case, and shows all of them for an empty search", () => {
    expect(searchTopics("")).toHaveLength(4);
    expect(searchTopics("  BILL ").map((t) => t.title)).toEqual(["Billing"]);
    expect(searchTopics("zebra")).toEqual([]);
  });
});

describe("complaint helpers", () => {
  it("falls back to the first category for a missing or unknown one, and keeps billing", () => {
    expect(normalizeCategory(undefined)).toBe("late_meal");
    expect(normalizeCategory("refund")).toBe("late_meal");
    expect(normalizeCategory("billing")).toBe("billing");
  });
  it("stores a meal without the word today and never longer than 80 characters", () => {
    expect(mealForTicket("Lunch today · Paneer bhurji")).toBe("Lunch · Paneer bhurji");
    expect(mealForTicket("m".repeat(200))).toHaveLength(80);
  });
});

describe("AC-ACC-25, 26, 28, 29 the privacy wording", () => {
  it("has the switches that do something (photos wait for the assistant)", () => {
    expect(PRIVACY_CHOICES.map((c) => c.title)).toEqual(["Use my health data", "Share allergy notes with my cook"]);
  });
  it("says the avoid list is always shared with the cook", () => {
    expect(PRIVACY_CHOICES[1].note).toMatch(/avoid list/i);
  });
  it("uses a 14 day waiting period and names the date", () => {
    expect(DELETE_WAIT_DAYS).toBe(14);
    expect(deleteDateLine("2026-01-15")).toBe("We have your request. We plan to delete your data on 15 Jan 2026 unless you cancel before then.");
  });
  it("never claims instant erasure everywhere (AC-ACC-30)", () => {
    expect(deleteDateLine("2026-01-15")).not.toMatch(/immediately|instantly/i);
  });
});
